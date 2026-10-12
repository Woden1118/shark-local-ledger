import React, { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/theme';

type Phase = 'preparing' | 'ready' | 'error' | 'unsupported' | 'development';
interface PwaStatus { phase: Phase; updateReady: boolean; standalone: boolean; }
const initialStatus: PwaStatus = { phase: 'preparing', updateReady: false, standalone: false };
let status = initialStatus;
let registration: ServiceWorkerRegistration | undefined;
let started = false;
let reloadAfterUpdate = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => status;
const getServerSnapshot = () => initialStatus;
function publish(change: Partial<PwaStatus>) {
  status = { ...status, ...change };
  listeners.forEach((listener) => listener());
}

async function checkOfflineResources(repair = false) {
  const worker = navigator.serviceWorker.controller || registration?.active;
  if (!worker) { publish({ phase: 'error' }); return; }
  try {
    const ready = await new Promise<boolean>((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => { channel.port1.close(); reject(new Error('Offline check timed out')); }, 8000);
      channel.port1.onmessage = (event) => {
        window.clearTimeout(timeout);
        channel.port1.close();
        resolve(event.data?.ready === true);
      };
      worker.postMessage({ type: repair ? 'REPAIR_OFFLINE' : 'CHECK_OFFLINE' }, [channel.port2]);
    });
    publish({ phase: ready ? 'ready' : 'error' });
  } catch {
    publish({ phase: 'error' });
  }
}

async function startPwa() {
  if (started) return;
  started = true;
  const iosNavigator = navigator as Navigator & { standalone?: boolean };
  publish({ standalone: iosNavigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches });
  if (__DEV__) { publish({ phase: 'development' }); return; }
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    publish({ phase: 'unsupported' });
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadAfterUpdate) window.location.reload();
    else void checkOfflineResources();
  });
  try {
    registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    const observeInstall = () => {
      const installing = registration?.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          publish({ updateReady: !!registration?.waiting && !!navigator.serviceWorker.controller });
        }
        if (installing.state === 'redundant' && !navigator.serviceWorker.controller) publish({ phase: 'error' });
      });
    };
    registration.addEventListener('updatefound', observeInstall);
    observeInstall();
    publish({ updateReady: !!registration.waiting });
    await navigator.serviceWorker.ready;
    await checkOfflineResources();
    // Safari can keep standalone storage separate; request persistence there too.
    await navigator.storage?.persist?.().catch(() => false);
  } catch {
    publish({ phase: 'error' });
  }
}

async function retryOfflineSetup() {
  publish({ phase: 'preparing' });
  if (!registration) { started = false; await startPwa(); }
  else {
    try { await registration.update(); } catch { /* Cached version may still work offline. */ }
    await checkOfflineResources(true);
  }
}

function applyUpdate() {
  if (!registration?.waiting) return;
  reloadAfterUpdate = true;
  registration.waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function PwaRuntime() {
  useEffect(() => { void startPwa(); }, []);
  return null;
}

const messages: Record<Phase, [string, string]> = {
  preparing: ['正在准备离线使用', '首次打开请保持联网，正在保存页面、图标和字体。'],
  ready: ['已可离线使用', '资源已保存，断网也能重新打开和记账。'],
  error: ['离线资源尚未准备完整', '请联网后重试，完成前暂时不要断网。'],
  unsupported: ['请打开正式 HTTPS 安装地址', '当前打开方式不支持保存离线资源。'],
  development: ['当前为开发预览', '请用正式安装地址添加到主屏幕，开发预览不支持离线。'],
};

export function PwaSettingsPanel() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [title, description] = messages[current.phase];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>离线使用</Text>
      <View style={styles.statusRow}>
        <Ionicons name={current.phase === 'ready' ? 'checkmark-circle' : 'cloud-download-outline'} size={21} color={current.phase === 'ready' ? Colors.incomeGreen : Colors.textSecondary} />
        <Text style={styles.status} testID="pwa-offline-status" accessibilityLiveRegion="polite">{title}</Text>
      </View>
      <Text style={styles.caption}>{description}</Text>
      {!current.standalone && (
        <View style={styles.instructions}>
          <Text style={styles.installTitle}>安装到 iPhone 桌面</Text>
          <Text style={styles.caption}>用 Safari 打开 → 分享 → 添加到主屏幕。添加后从桌面图标打开，等待“已可离线使用”。</Text>
        </View>
      )}
      <Text style={styles.backup}>账单只保存在这台设备，请定期导出 JSON 备份。</Text>
      {current.phase === 'error' && (
        <TouchableOpacity style={styles.button} onPress={() => void retryOfflineSetup()} accessibilityRole="button" accessibilityLabel="重新准备离线使用">
          <Text style={styles.buttonText}>联网后重试</Text>
        </TouchableOpacity>
      )}
      {current.updateReady && (
        <TouchableOpacity style={styles.button} onPress={applyUpdate} accessibilityRole="button" accessibilityLabel="更新应用并重新打开">
          <Text style={styles.buttonText}>发现新版本，更新并重新打开</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.cardBackground, borderRadius: 14, padding: 16, marginBottom: 16 },
  title: { fontSize: 15, fontWeight: '700', color: Colors.textDark, marginBottom: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { fontSize: 14, fontWeight: '600', color: Colors.textDark, flex: 1 },
  caption: { fontSize: 12, lineHeight: 20, color: Colors.textSecondary, marginTop: 6 },
  instructions: { backgroundColor: Colors.background, borderRadius: 10, padding: 12, marginTop: 14 },
  installTitle: { fontSize: 12, fontWeight: '600', color: Colors.textRegular },
  backup: { fontSize: 11, lineHeight: 18, color: Colors.textSecondary, marginTop: 12 },
  button: { minHeight: 44, borderRadius: 10, backgroundColor: Colors.primaryYellowLight, alignItems: 'center', justifyContent: 'center', marginTop: 12, padding: 10 },
  buttonText: { color: Colors.textDark, fontSize: 12, fontWeight: '600' },
});
