import dayjs from 'dayjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { getAppPaths } from '@main/paths';
import { AppError, ERROR_CODES } from '@shared/ipc';

/**
 * 衣物举证照片本地存储服务（存放在 userData/photos/YYYY/MM/）
 */
export const photoService = {
  savePhoto(dataUrl: string, keyPrefix: string, seq: number): { relativePath: string } {
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      throw new AppError(ERROR_CODES.SYS_002, '无效的图片数据格式');
    }

    const { photoDir } = getAppPaths();
    const year = dayjs().format('YYYY');
    const month = dayjs().format('MM');
    const targetDir = join(photoDir, year, month);
    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    const safePrefix = keyPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
    const fileName = `${safePrefix}_${seq}.jpg`;
    const fullPath = join(targetDir, fileName);
    const buf = Buffer.from(match[2], 'base64');
    writeFileSync(fullPath, buf);

    return {
      relativePath: `${year}/${month}/${fileName}`
    };
  },

  readPhotoBase64(relativePath: string): { dataUrl: string } {
    const { photoDir } = getAppPaths();
    // 防止路径穿越
    const normalized = relativePath.replace(/\\/g, '/').replace(/\.\./g, '');
    const fullPath = join(photoDir, normalized);
    if (!existsSync(fullPath)) {
      throw new AppError(ERROR_CODES.SYS_002, '照片文件不存在');
    }
    const buf = readFileSync(fullPath);
    return {
      dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`
    };
  }
};
