import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Typography, Colors, Layout } from '../../constants/theme';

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

const observedRegistrations = new WeakSet<ServiceWorkerRegistration>();
const observedWorkers = new WeakSet<ServiceWorker>();
let runtimeListenersStarted = false;
let setupInFlight: Promise<void> | undefined;
let checkInFlight: Promise<void> | undefined;
let retryInFlight: Promise<void> | undefined;
let lastAutomaticRetry = -Infinity;

function withTimeout<T>(promise: PromiseLike<T>, milliseconds: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('Offline setup timed out')), milliseconds);
    Promise.resolve(promise).then(
      (value) => { window.clearTimeout(timeout); resolve(value); },
      (error) => { window.clearTimeout(timeout); reject(error); },
    );
  });
}

function askWorker(worker: ServiceWorker, repair: boolean): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => {
      channel.port1.close();
      reject(new Error('Offline check timed out'));
    }, repair ? 35000 : 8000);
    channel.port1.onmessage = (event) => {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(event.data?.ready === true);
    };
    try {
      worker.postMessage({ type: repair ? 'REPAIR_OFFLINE' : 'CHECK_OFFLINE' }, [channel.port2]);
    } catch (error) {
      window.clearTimeout(timeout);
      channel.port1.close();
      reject(error);
    }
  });
}

function checkOfflineResources(repair = false): Promise<void> {
  if (checkInFlight) return checkInFlight;
  checkInFlight = (async () => {
    const worker = navigator.serviceWorker.controller || registration?.active;
    if (!worker) { publish({ phase: 'error' }); return; }
    try {
      let ready = await askWorker(worker, repair && navigator.onLine !== false);
      if (!ready && !repair && navigator.onLine !== false) {
        publish({ phase: 'preparing' });
        ready = await askWorker(worker, true);
      }
      publish({ phase: ready ? 'ready' : 'error' });
    } catch {
      publish({ phase: 'error' });
    }
  })().finally(() => { checkInFlight = undefined; });
  return checkInFlight;
}

function recoverWhenAvailable() {
  if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
  // Browser focus/online events can arrive together. One bounded attempt per
  // transition is enough; a failed connection must not create a retry loop.
  if (setupInFlight || checkInFlight || retryInFlight || Date.now() - lastAutomaticRetry < 15000) return;
  lastAutomaticRetry = Date.now();
  if (status.phase === 'ready') void checkOfflineResources();
  else void retryOfflineSetup();
}

function startPwa(): Promise<void> {
  if (setupInFlight) return setupInFlight;
  if (started) return Promise.resolve();
  started = true;
  const iosNavigator = navigator as Navigator & { standalone?: boolean };
  publish({ standalone: iosNavigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches });
  if (__DEV__) { publish({ phase: 'development' }); return Promise.resolve(); }
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    publish({ phase: 'unsupported' });
    return Promise.resolve();
  }
  if (!runtimeListenersStarted) {
    runtimeListenersStarted = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadAfterUpdate) window.location.reload();
      else void checkOfflineResources();
    });
    window.addEventListener('online', recoverWhenAvailable);
    document.addEventListener('visibilitychange', recoverWhenAvailable);
  }
  setupInFlight = (async () => {
    try {
      registration = await withTimeout(navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }), 15000);
      const observeInstall = () => {
        const installing = registration?.installing;
        if (!installing || observedWorkers.has(installing)) return;
        observedWorkers.add(installing);
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') {
            publish({ updateReady: !!registration?.waiting && !!navigator.serviceWorker.controller });
          }
          if (installing.state === 'redundant' && !navigator.serviceWorker.controller) publish({ phase: 'error' });
        });
      };
      if (!observedRegistrations.has(registration)) {
        observedRegistrations.add(registration);
        registration.addEventListener('updatefound', observeInstall);
      }
      observeInstall();
      publish({ updateReady: !!registration.waiting });
      if (!navigator.serviceWorker.controller && !registration.active) {
        await withTimeout(navigator.serviceWorker.ready, 30000);
      }
      await checkOfflineResources();
      // Standalone Safari can use separate storage. This request must not block
      // an already-ready application or require users to clear their data.
      void navigator.storage?.persist?.().catch(() => false);
    } catch {
      started = false;
      if (navigator.serviceWorker.controller || registration?.active) await checkOfflineResources();
      else publish({ phase: 'error' });
    }
  })().finally(() => { setupInFlight = undefined; });
  return setupInFlight;
}

function retryOfflineSetup(): Promise<void> {
  if (retryInFlight) return retryInFlight;
  retryInFlight = (async () => {
    publish({ phase: 'preparing' });
    if (!registration || (!registration.active && !navigator.serviceWorker.controller)) {
      started = false;
      await startPwa();
    } else {
      try { await withTimeout(registration.update(), 15000); } catch { /* Cached resources can still work offline. */ }
      publish({ updateReady: !!registration.waiting });
      await checkOfflineResources(true);
    }
  })().finally(() => { retryInFlight = undefined; });
  return retryInFlight;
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

export function PwaInstallHint() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  if (current.standalone || dismissed) return null;
  return (
    <View style={styles.installHint}>
      <View style={styles.installHintRow}>
        <TouchableOpacity style={styles.installHintAction} onPress={() => setExpanded(value => !value)} accessibilityRole="button" accessibilityLabel="查看全屏打开方法" accessibilityState={{ expanded }}>
          <Ionicons name="share-outline" size={17} color="#7A6B27" />
          <Text style={styles.installHintText}>添加到主屏幕，全屏打开</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-forward'} size={14} color="#7A6B27" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.installHintClose} onPress={() => setDismissed(true)} accessibilityRole="button" accessibilityLabel="关闭全屏提示"><Ionicons name="close" size={17} color="#7A6B27" /></TouchableOpacity>
      </View>
      {expanded ? <Text style={styles.installHintSteps}>在 Safari 点“分享” → “添加到主屏幕”，开启“作为网页 App 打开”（如有），再点“添加”。以后从桌面图标进入，就不会显示浏览器地址栏。</Text> : null}
    </View>
  );
}

const messages: Record<Phase, [string, string]> = {
  preparing: ['正在准备离线使用', '首次打开请保持联网，正在保存页面、图标和字体。'],
  ready: ['已可离线使用', '资源已保存，断网也能重新打开和记账。'],
  error: ['离线资源尚未准备完整', '恢复网络或重新打开时会自动重试，也可以点下方按钮。完成前请保持联网。'],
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
        <Ionicons name={current.phase === 'ready' ? 'checkmark-circle-outline' : 'cloud-download-outline'} size={21} color={current.phase === 'ready' ? Colors.incomeGreen : Colors.textSecondary} />
        <Text style={styles.status} testID="pwa-offline-status" accessibilityLiveRegion="polite">{title}</Text>
      </View>
      <Text style={styles.caption}>{description}</Text>
      {!current.standalone && (
        <View style={styles.instructions}>
          <Text style={styles.installTitle}>安装到 iPhone 桌面</Text>
          <Text style={styles.caption}>Safari 点“分享” → “添加到主屏幕”，开启“作为网页 App 打开”（如有），再点“添加”。从桌面图标打开后不显示浏览器地址栏；首次请等待“已可离线使用”。系统状态栏仍由手机控制。</Text>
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
  installHint: { backgroundColor: '#FFFCED', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#F0E8C6' },
  installHintRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  installHintAction: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center' },
  installHintText: { fontSize: 12, color: '#7A6B27', flexShrink: 1 },
  installHintClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  installHintSteps: { ...Typography.body, color: '#7A6B27', paddingHorizontal: 16, paddingBottom: 12 },
  card: { backgroundColor: Colors.cardBackground, borderRadius: Layout.cardRadius, padding: 16, marginBottom: 16 },
  title: { ...Typography.section, color: Colors.textDark, marginBottom: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { ...Typography.bodyStrong, color: Colors.textDark, flex: 1 },
  caption: { fontSize: 12, lineHeight: 20, color: Colors.textSecondary, marginTop: 6 },
  instructions: { backgroundColor: Colors.background, borderRadius: Layout.controlRadius, padding: 12, marginTop: 14 },
  installTitle: { fontSize: 12, fontWeight: '500', color: Colors.textRegular },
  backup: { ...Typography.caption, color: Colors.textSecondary, marginTop: 12 },
  button: { minHeight: 44, borderRadius: Layout.controlRadius, backgroundColor: Colors.primaryYellowLight, alignItems: 'center', justifyContent: 'center', marginTop: 12, padding: 10 },
  buttonText: { color: Colors.textDark, fontSize: 12, fontWeight: '500' },
});
