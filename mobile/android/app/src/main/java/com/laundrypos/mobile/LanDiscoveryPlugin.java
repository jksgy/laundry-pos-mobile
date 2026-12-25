package com.laundrypos.mobile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "LanDiscovery")
public class LanDiscoveryPlugin extends Plugin {
    private static final int DISCOVERY_PORT = 18681;
    private static final String DISCOVERY_MAGIC = "LAUNDRY_POS_DISCOVER";

    @PluginMethod
    public void discover(PluginCall call) {
        int timeoutMs = call.getInt("timeoutMs", 1600);
        new Thread(() -> {
            JSArray hosts = new JSArray();
            Set<String> seenUrls = new HashSet<>();
            DatagramSocket socket = null;
            try {
                socket = new DatagramSocket();
                socket.setBroadcast(true);
                socket.setSoTimeout(350);

                byte[] sendData = DISCOVERY_MAGIC.getBytes(StandardCharsets.UTF_8);

                // 1. 发送全局广播 255.255.255.255
                try {
                    DatagramPacket globalPacket = new DatagramPacket(
                        sendData, sendData.length, InetAddress.getByName("255.255.255.255"), DISCOVERY_PORT
                    );
                    socket.send(globalPacket);
                } catch (Exception ignored) {
                }

                // 2. 向所有活跃网卡的子网广播地址发送探测包（兼容部分禁用全网广播的路由器）
                Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
                while (interfaces != null && interfaces.hasMoreElements()) {
                    NetworkInterface ni = interfaces.nextElement();
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                        InetAddress broadcast = ia.getBroadcast();
                        if (broadcast != null) {
                            try {
                                DatagramPacket p = new DatagramPacket(
                                    sendData, sendData.length, broadcast, DISCOVERY_PORT
                                );
                                socket.send(p);
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }

                long deadline = System.currentTimeMillis() + timeoutMs;
                byte[] buf = new byte[2048];
                while (System.currentTimeMillis() < deadline) {
                    DatagramPacket recv = new DatagramPacket(buf, buf.length);
                    try {
                        socket.receive(recv);
                        String text = new String(recv.getData(), 0, recv.getLength(), StandardCharsets.UTF_8).trim();
                        JSONObject json = new JSONObject(text);
                        if (!"laundry-pos-local".equals(json.optString("app"))) continue;

                        String ip = recv.getAddress().getHostAddress();
                        int port = json.optInt("port", 18680);
                        String url = "http://" + ip + ":" + port;
                        if (seenUrls.contains(url)) continue;
                        seenUrls.add(url);

                        JSObject item = new JSObject();
                        item.put("ip", ip);
                        item.put("port", port);
                        item.put("url", url);
                        item.put("shopName", json.optString("shopName", "洗衣店收银系统"));
                        item.put("version", json.optString("version", "1.0.0"));
                        hosts.put(item);
                    } catch (SocketTimeoutException ignored) {
                        // 继续等待直到总超时
                    } catch (Exception ignored) {
                    }
                }

                JSObject ret = new JSObject();
                ret.put("hosts", hosts);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("局域网搜索失败: " + e.getMessage());
            } finally {
                if (socket != null) {
                    socket.close();
                }
            }
        }).start();
    }
}
