import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { createSocket, type Socket as UdpSocket } from 'dgram';
import { networkInterfaces } from 'os';
import { randomBytes } from 'crypto';
import QRCode from 'qrcode';
import { invokeRegisteredHandler } from '@main/ipc/registry';
import { staffService } from '@main/services/staff.service';
import { settingService } from '@main/services/setting.service';
import { operationLogService } from '@main/services/operationLog.service';
import { logger } from '@main/logger';
import {
  AppError,
  ERROR_CODES,
  IPC_CHANNELS,
  type LanAddressItemVO,
  type LanServerStatusVO,
  type Result,
  type StaffVO
} from '@shared/ipc';

const DEFAULT_LAN_PORT = 18680;
const DISCOVERY_UDP_PORT = 18681;
const DISCOVERY_MAGIC = 'LAUNDRY_POS_DISCOVER';
const MAX_PORT_ATTEMPTS = 10;
const MOBILE_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_JSON_BODY_BYTES = 15 * 1024 * 1024; // 允许手机端上传 Base64 衣物照片

/**
 * 手机端允许通过局域网 RPC 调用的业务通道白名单
 * 明确排除本地文件弹窗、数据库恢复、演示数据生成等桌面高危通道
 */
const ALLOWED_MOBILE_CHANNELS = new Set<string>([
  IPC_CHANNELS.AUTH_AUTHORIZE,
  IPC_CHANNELS.SETTING_GET_ALL,
  IPC_CHANNELS.CATALOG_GET_FULL,
  IPC_CHANNELS.PHOTO_SAVE,
  IPC_CHANNELS.PHOTO_READ_BASE64,
  IPC_CHANNELS.HELD_LIST,
  IPC_CHANNELS.HELD_SAVE,
  IPC_CHANNELS.HELD_DELETE,
  IPC_CHANNELS.ORDER_CREATE,
  IPC_CHANNELS.ORDER_LIST,
  IPC_CHANNELS.ORDER_DETAIL,
  IPC_CHANNELS.ORDER_REFUND,
  IPC_CHANNELS.ORDER_VOID,
  IPC_CHANNELS.ORDER_REFUND_ITEM,
  IPC_CHANNELS.ORDER_ADD_ITEM,
  IPC_CHANNELS.PRINTER_PRINT_RECEIPT,
  IPC_CHANNELS.PRINTER_PRINT_LABELS,
  IPC_CHANNELS.PRINTER_GET_CONFIG,
  IPC_CHANNELS.MEMBER_LEVEL_LIST,
  IPC_CHANNELS.MEMBER_RECHARGE_RULE_LIST,
  IPC_CHANNELS.MEMBER_CARD_TEMPLATE_LIST,
  IPC_CHANNELS.MEMBER_LIST,
  IPC_CHANNELS.MEMBER_SEARCH_QUICK,
  IPC_CHANNELS.MEMBER_DETAIL,
  IPC_CHANNELS.MEMBER_CREATE,
  IPC_CHANNELS.MEMBER_UPDATE,
  IPC_CHANNELS.MEMBER_RECHARGE,
  IPC_CHANNELS.MEMBER_SELL_CARD,
  IPC_CHANNELS.RACK_LIST,
  IPC_CHANNELS.ITEM_LIST,
  IPC_CHANNELS.ITEM_DETAIL,
  IPC_CHANNELS.ITEM_TRANSITION,
  IPC_CHANNELS.ITEM_ASSIGN_RACK,
  IPC_CHANNELS.ITEM_REWASH,
  IPC_CHANNELS.ITEM_EXCEPTION,
  IPC_CHANNELS.PICKUP_SEARCH,
  IPC_CHANNELS.PICKUP_EXECUTE,
  IPC_CHANNELS.HOME_REMINDERS,
  IPC_CHANNELS.SHIFT_CURRENT,
  IPC_CHANNELS.SHIFT_OPEN,
  IPC_CHANNELS.SHIFT_CLOSE,
  IPC_CHANNELS.SHIFT_LIST,
  IPC_CHANNELS.EXPENSE_CREATE,
  IPC_CHANNELS.EXPENSE_LIST,
  IPC_CHANNELS.REPORT_DASHBOARD,
  IPC_CHANNELS.REPORT_SUMMARY,
  IPC_CHANNELS.REPORT_BY_PAY_METHOD,
  IPC_CHANNELS.REPORT_BY_CATEGORY,
  IPC_CHANNELS.REPORT_BY_SERVICE,
  IPC_CHANNELS.REPORT_BY_STAFF,
  IPC_CHANNELS.REPORT_MEMBER_STATS,
  IPC_CHANNELS.REPORT_EXPENSE_STATS,
  IPC_CHANNELS.REPORT_PROFIT,
  IPC_CHANNELS.REPORT_DAILY_TREND
]);

interface MobileSession {
  token: string;
  staffId: number;
  deviceName: string;
  createdAtMs: number;
  lastActiveMs: number;
}

class LanApiServer {
  private server: Server | null = null;
  private udpSocket: UdpSocket | null = null;
  private port = DEFAULT_LAN_PORT;
  private running = false;
  private errorMessage: string | null = null;
  private appVersion = '1.0.0';
  private readonly sessions = new Map<string, MobileSession>();

  async start(options?: { port?: number; appVersion?: string }): Promise<number> {
    if (this.running && this.server) {
      return this.port;
    }
    if (options?.appVersion) {
      this.appVersion = options.appVersion;
    }
    const basePort = options?.port ?? DEFAULT_LAN_PORT;
    this.errorMessage = null;

    for (let offset = 0; offset < MAX_PORT_ATTEMPTS; offset++) {
      const candidate = basePort + offset;
      try {
        await this.listenOnPort(candidate);
        this.port = candidate;
        this.running = true;
        this.startUdpDiscovery();
        logger.info(`[LAN] 局域网手机端同步服务已启动，端口: ${candidate}`);
        return candidate;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EADDRINUSE' && offset < MAX_PORT_ATTEMPTS - 1) {
          continue;
        }
        this.errorMessage = (err as Error).message || String(err);
        logger.error('[LAN] 局域网服务启动失败:', err);
        throw err;
      }
    }

    throw new Error('无可用局域网服务端口');
  }

  async stop(): Promise<void> {
    this.stopUdpDiscovery();
    if (!this.server) {
      this.running = false;
      return;
    }
    const srv = this.server;
    this.server = null;
    this.running = false;
    this.sessions.clear();
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
    logger.info('[LAN] 局域网手机端同步服务已停止');
  }

  /**
   * 启动 UDP 局域网自动发现响应器（端口 18681），手机端广播后立即回复本机连接信息
   */
  private startUdpDiscovery(): void {
    this.stopUdpDiscovery();
    try {
      const sock = createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', (err) => {
        logger.warn('[LAN-UDP] 自动发现服务异常（不影响手动/扫码连接）:', err.message);
      });
      sock.on('message', (msg, rinfo) => {
        const text = msg.toString('utf8').trim();
        if (text !== DISCOVERY_MAGIC) return;
        const shopName = settingService.get('shopName') || '洗衣店收银系统';
        const reply = JSON.stringify({
          app: 'laundry-pos-local',
          shopName,
          version: this.appVersion,
          port: this.port
        });
        const buf = Buffer.from(reply, 'utf8');
        sock.send(buf, 0, buf.length, rinfo.port, rinfo.address, () => undefined);
      });
      sock.bind(DISCOVERY_UDP_PORT, '0.0.0.0', () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // ignore
        }
        logger.info(`[LAN-UDP] 局域网自动发现服务已就绪，UDP 端口: ${DISCOVERY_UDP_PORT}`);
      });
      this.udpSocket = sock;
    } catch (err) {
      logger.warn('[LAN-UDP] 无法启动 UDP 自动发现:', err);
    }
  }

  private stopUdpDiscovery(): void {
    if (!this.udpSocket) return;
    try {
      this.udpSocket.close();
    } catch {
      // ignore
    }
    this.udpSocket = null;
  }

  private listenOnPort(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const srv = createServer((req, res) => {
        void this.handleRequest(req, res);
      });

      const onError = (err: Error): void => {
        srv.removeListener('listening', onListening);
        reject(err);
      };

      const onListening = (): void => {
        srv.removeListener('error', onError);
        this.server = srv;
        resolve();
      };

      srv.once('error', onError);
      srv.once('listening', onListening);
      srv.listen(port, '0.0.0.0');
    });
  }

  private pruneSessions(nowMs = Date.now()): void {
    for (const [token, s] of this.sessions.entries()) {
      if (nowMs - s.lastActiveMs > MOBILE_SESSION_TTL_MS) {
        this.sessions.delete(token);
      }
    }
  }

  private resolveStaffByToken(authHeader?: string): { session: MobileSession; staff: StaffVO } | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    this.pruneSessions();
    const session = this.sessions.get(token);
    if (!session) return null;

    const staff = staffService.getById(session.staffId);
    if (!staff || staff.status !== 'active') {
      this.sessions.delete(token);
      return null;
    }
    session.lastActiveMs = Date.now();
    return { session, staff };
  }

  private setCorsHeaders(res: ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  private sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
    this.setCorsHeaders(res);
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }

  private readJsonBody(req: IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      req.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_JSON_BODY_BYTES) {
          reject(new AppError(ERROR_CODES.SYS_002, '请求体过大'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (chunks.length === 0) {
          resolve(undefined);
          return;
        }
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve(undefined);
          return;
        }
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new AppError(ERROR_CODES.SYS_002, '无效的 JSON 请求格式'));
        }
      });

      req.on('error', (err) => reject(err));
    });
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    this.setCorsHeaders(res);
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const pathname = urlObj.pathname;

    try {
      // 1. 健康检查与门店基础信息（手机端扫码绑定后首次握手）
      if (method === 'GET' && pathname === '/api/ping') {
        const initialized = staffService.countAll() > 0;
        const shopName = settingService.get('shopName') || '洗衣店收银系统';
        this.sendJson(res, 200, {
          success: true,
          data: {
            ok: true,
            app: 'laundry-pos-local',
            version: this.appVersion,
            shopName,
            initialized,
            serverTime: new Date().toISOString()
          }
        });
        return;
      }

      // 2. 手机端登录列表
      if (method === 'GET' && pathname === '/api/auth/login-list') {
        const list = staffService.listLoginCards();
        this.sendJson(res, 200, { success: true, data: list });
        return;
      }

      // 3. 手机端独立 PIN 登录（不影响电脑端当前登录状态）
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = (await this.readJsonBody(req)) as
          | { staffId?: number; pin?: string; deviceName?: string }
          | undefined;
        if (!body?.staffId || !body?.pin) {
          throw new AppError(ERROR_CODES.SYS_002, '请选择员工并输入 PIN 码');
        }
        const staff = staffService.verifyStaffPin(Number(body.staffId), String(body.pin));
        const token = randomBytes(32).toString('hex');
        const nowMs = Date.now();
        this.sessions.set(token, {
          token,
          staffId: staff.id,
          deviceName: String(body.deviceName || 'Android手机').slice(0, 60),
          createdAtMs: nowMs,
          lastActiveMs: nowMs
        });

        operationLogService.log({
          staffId: staff.id,
          action: 'MOBILE_LOGIN',
          targetType: 'staff',
          targetId: staff.id,
          remark: `${staff.name} 通过手机端登录（${body.deviceName || 'Android手机'}）`
        });

        this.sendJson(res, 200, {
          success: true,
          data: { token, staff }
        });
        return;
      }

      // 4. 手机端退出登录
      if (method === 'POST' && pathname === '/api/auth/logout') {
        const resolved = this.resolveStaffByToken(req.headers.authorization);
        if (resolved) {
          this.sessions.delete(resolved.session.token);
        }
        this.sendJson(res, 200, { success: true, data: null });
        return;
      }

      // 5. 手机端获取当前登录员工
      if (method === 'GET' && pathname === '/api/auth/me') {
        const resolved = this.resolveStaffByToken(req.headers.authorization);
        if (!resolved) {
          throw new AppError(ERROR_CODES.AUTH_003, '手机端登录已失效，请重新输入 PIN 登录');
        }
        this.sendJson(res, 200, { success: true, data: resolved.staff });
        return;
      }

      // 6. 通用安全 RPC 网关：POST /api/rpc/<channel>
      if (method === 'POST' && pathname.startsWith('/api/rpc/')) {
        const channel = decodeURIComponent(pathname.slice('/api/rpc/'.length));
        if (!ALLOWED_MOBILE_CHANNELS.has(channel)) {
          this.sendJson(res, 403, {
            success: false,
            error: {
              code: ERROR_CODES.AUTH_004,
              message: `手机端未开放该接口: ${channel}`
            }
          } satisfies Result<never>);
          return;
        }

        const resolved = this.resolveStaffByToken(req.headers.authorization);
        const body = await this.readJsonBody(req);
        const result = await invokeRegisteredHandler(channel, body, {
          staff: resolved?.staff ?? null,
          locked: false
        });
        this.sendJson(res, 200, result);
        return;
      }

      this.sendJson(res, 404, {
        success: false,
        error: {
          code: ERROR_CODES.SYS_002,
          message: `未找到接口: ${pathname}`
        }
      });
    } catch (err) {
      if (err instanceof AppError) {
        this.sendJson(res, 200, {
          success: false,
          error: {
            code: err.code,
            message: err.message,
            details: err.details
          }
        });
        return;
      }
      logger.error('[LAN] 请求处理异常:', err);
      this.sendJson(res, 500, {
        success: false,
        error: {
          code: ERROR_CODES.SYS_001,
          message: '局域网服务内部错误'
        }
      });
    }
  }

  /**
   * 枚举本机可用的局域网 IPv4 地址，优先推荐真实无线/有线网卡
   */
  private listCandidateAddresses(): Array<{ name: string; ip: string; score: number }> {
    const ifaces = networkInterfaces();
    const list: Array<{ name: string; ip: string; score: number }> = [];

    for (const [name, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      for (const item of entries) {
        if (item.family !== 'IPv4' || item.internal) continue;
        if (item.address.startsWith('169.254.')) continue;

        const lower = name.toLowerCase();
        const isVirtual =
          lower.includes('vmware') ||
          lower.includes('vmnet') ||
          lower.includes('virtual') ||
          lower.includes('vbox') ||
          lower.includes('docker') ||
          lower.includes('wsl') ||
          lower.includes('hyper-v');

        let score = isVirtual ? 10 : 50;
        if (!isVirtual && (lower.includes('wlan') || lower.includes('wi-fi') || lower.includes('wifi'))) {
          score = 100;
        } else if (!isVirtual && (lower.includes('ethernet') || lower.includes('以太网'))) {
          score = 90;
        }
        list.push({ name, ip: item.address, score });
      }
    }

    return list.sort((a, b) => b.score - a.score);
  }

  async getStatus(): Promise<LanServerStatusVO> {
    this.pruneSessions();
    const candidates = this.listCandidateAddresses();
    const addresses: LanAddressItemVO[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const url = `http://${c.ip}:${this.port}`;
      const qrDataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 2
      });
      addresses.push({
        name: c.name,
        ip: c.ip,
        url,
        qrDataUrl,
        recommended: i === 0
      });
    }

    return {
      running: this.running,
      port: this.port,
      primaryUrl: addresses[0]?.url ?? null,
      primaryQrDataUrl: addresses[0]?.qrDataUrl ?? null,
      addresses,
      activeMobileCount: this.sessions.size,
      errorMessage: this.errorMessage
    };
  }
}

export const lanServer = new LanApiServer();
