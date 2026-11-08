import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, AppState, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useBookkeeping } from '../../context/BookkeepingContext';
import * as db from '../../database/db';
import { configurePrivacy, disablePrivacy, readPrivacy, verifyPrivacy } from '../../database/privacy';
import { exportTextFile } from '../../utils/exportTextFile';
import { FormInput } from '../common/FormInput';

export function PrivacyGate({ children }: { children: React.ReactNode }) {
  const { dataVersion, lockRequested, refreshData, preferences } = useBookkeeping();
  const [config, setConfig] = useState(readPrivacy);
  const [locked, setLocked] = useState(() => !!readPrivacy());
  const [pin, setPin] = useState(''); const [recovery, setRecovery] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { const timer = setTimeout(() => setConfig(readPrivacy()), 0); return () => clearTimeout(timer); }, [dataVersion]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state !== 'active' && readPrivacy()) { setLocked(true); setPin(''); setError(''); } });
    return () => listener.remove();
  }, []);
  useEffect(() => { if (!lockRequested) return; const timer = setTimeout(() => { if (readPrivacy()) { setLocked(true); setPin(''); setError(''); } }, 0); return () => clearTimeout(timer); }, [lockRequested]);
  const unlock = async () => {
    if (busy) return;
    let failures = { count: 0, until: 0 }; try { failures = JSON.parse(db.getSetting('privacy.failures')) || failures; } catch { /* Initial attempt. */ }
    if (failures.until > Date.now()) { setError(`请 ${Math.ceil((failures.until - Date.now()) / 1000)} 秒后再试`); return; }
    setBusy(true);
    try {
      if (await verifyPrivacy(pin, recovery)) {
        if (recovery) { disablePrivacy(); refreshData(); }
        setLocked(false); setPin(''); setError(''); setRecovery(false);
        try { db.setSetting('privacy.failures', ''); } catch { /* Still allow exporting a backup when storage is full. */ }
      } else {
        const count = (Number(failures.count) || 0) + 1;
        db.setSetting('privacy.failures', JSON.stringify({ count: count >= 5 ? 0 : count, until: count >= 5 ? Date.now() + 30000 : 0 }));
        setError(count >= 5 ? '连续输入错误，请 30 秒后再试' : '解锁码不正确，请重试'); setPin('');
      }
    } catch { setError('暂时无法验证，请稍后重试'); }
    finally { setBusy(false); }
  };
  return <>{children}{locked && config ? <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => {}}>
    <SafeAreaView style={styles.screen}>
      <View style={[styles.lockIcon, { backgroundColor: preferences.accent }]}><Ionicons name="lock-closed-outline" size={IconSizes.category} color={Colors.textDark} /></View>
      <Text style={styles.title}>账本已锁定</Text><Text style={styles.hint}>{recovery ? '输入恢复码将解锁并关闭隐私锁。' : '输入六位解锁码，继续查看本机账本。'}</Text>
      <FormInput accent={preferences.accent} error={!!error} editable={!busy} variant={recovery ? 'text' : 'pin'} containerStyle={styles.pinInput} style={recovery ? styles.recoveryInput : undefined} value={pin} onChangeText={value => { setPin(value); setError(''); }} secureTextEntry={!recovery} keyboardType={recovery ? 'default' : 'number-pad'} maxLength={recovery ? 40 : 6} accessibilityLabel={recovery ? '隐私锁恢复码' : '账本解锁码'} returnKeyType="done" onSubmitEditing={() => { void unlock(); }} autoCapitalize="none" autoCorrect={false} />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <TouchableOpacity style={[styles.primary, { backgroundColor: preferences.accent }]} disabled={busy} onPress={() => { void unlock(); }} accessibilityRole="button" accessibilityLabel="解锁账本"><Text style={styles.text}>{busy ? '验证中…' : '解锁'}</Text></TouchableOpacity>
      <TouchableOpacity style={styles.action} onPress={() => { setRecovery(value => !value); setPin(''); setError(''); }} accessibilityRole="button" accessibilityLabel="使用恢复码解锁"><Text style={styles.hint}>{recovery ? '返回解锁码' : '忘记解锁码？使用恢复码'}</Text></TouchableOpacity>
    </SafeAreaView>
  </Modal> : null}</>;
}

export function PrivacySettings() {
  const { refreshData, lockApp, preferences } = useBookkeeping();
  const [enabled, setEnabled] = useState(() => !!readPrivacy());
  const [current, setCurrent] = useState(''); const [pin, setPin] = useState(''); const [confirmation, setConfirmation] = useState(''); const [recovery, setRecovery] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return; setError('');
    if (!/^\d{6}$/.test(pin) || pin !== confirmation) { setError('请输入两次相同的六位数字解锁码'); return; }
    setBusy(true);
    try {
      if (enabled && !await verifyPrivacy(current)) throw new Error('当前解锁码不正确');
      const code = await configurePrivacy(pin); setRecovery(code); setEnabled(true); setPin(''); setConfirmation(''); setCurrent(''); refreshData();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  };
  const disable = async () => { try { if (!await verifyPrivacy(current)) throw new Error('当前解锁码不正确'); disablePrivacy(); setEnabled(false); setRecovery(''); setCurrent(''); refreshData(); } catch (cause) { setError((cause as Error).message); } };
  return <ScrollView contentContainerStyle={styles.settings} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>{enabled ? '隐私锁已开启' : '设置本机隐私锁'}</Text>
    <Text style={styles.hint}>切到后台或重新打开时需要解锁。此功能保护应用界面；本机数据与导出备份未加密，请同时使用设备密码。</Text>
    {enabled ? <><Text style={styles.label}>当前解锁码</Text><FormInput accent={preferences.accent} variant="pin" editable={!busy} value={current} onChangeText={setCurrent} keyboardType="number-pad" secureTextEntry maxLength={6} accessibilityLabel="当前隐私解锁码" /></> : null}
    <Text style={styles.label}>{enabled ? '新解锁码' : '六位数字解锁码'}</Text><FormInput accent={preferences.accent} variant="pin" editable={!busy} value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} accessibilityLabel="设置隐私解锁码" />
    <Text style={styles.label}>再输入一次</Text><FormInput accent={preferences.accent} variant="pin" editable={!busy} value={confirmation} onChangeText={setConfirmation} keyboardType="number-pad" secureTextEntry maxLength={6} accessibilityLabel="确认隐私解锁码" />
    <TouchableOpacity style={[styles.primary, { backgroundColor: preferences.accent }]} onPress={() => { void save(); }} disabled={busy} accessibilityRole="button" accessibilityLabel="保存隐私锁"><Text style={styles.text}>{busy ? '保存中…' : '保存隐私锁'}</Text></TouchableOpacity>
    {enabled ? <View style={styles.row}><TouchableOpacity style={styles.action} onPress={lockApp} accessibilityRole="button" accessibilityLabel="立即锁定账本"><Text style={styles.text}>立即锁定</Text></TouchableOpacity><TouchableOpacity style={styles.action} onPress={() => { void disable(); }} accessibilityRole="button" accessibilityLabel="关闭隐私锁"><Text style={[styles.text, styles.dangerText]}>关闭隐私锁</Text></TouchableOpacity></View> : null}
    {recovery ? <View style={styles.recovery}><Text style={styles.label}>请妥善保存恢复码</Text><Text selectable style={styles.code} testID="privacy-recovery-code">{recovery}</Text><Text style={styles.hint}>忘记解锁码时可用它恢复访问；此码只在本次设置后显示，也不会包含在账本备份里。</Text><TouchableOpacity style={styles.action} accessibilityRole="button" accessibilityLabel="保存隐私恢复码" onPress={() => { void exportTextFile(`Woden 记账本恢复码：\n${recovery}\n请勿与他人分享。`, '账本隐私恢复码.txt', { mimeType: 'text/plain', title: '保存恢复码', uti: 'public.plain-text' }).catch(() => setError('恢复码保存失败，可先长按复制记录')); }}><Text style={styles.text}>保存恢复码文件</Text></TouchableOpacity></View> : null}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.cardBackground, paddingHorizontal: Layout.page },
  lockIcon: { width: 64, height: 64, borderRadius: Layout.cardRadius, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  title: { ...Typography.title, color: Colors.textDark, marginBottom: 12 },
  hint: { ...Typography.caption, color: Colors.textSecondary }, text: { ...Typography.bodyStrong, color: Colors.textDark },
  pinInput: { width: '100%', maxWidth: 340, marginVertical: 24 }, recoveryInput: { textAlign: 'left', letterSpacing: 0 },
  primary: { minHeight: Layout.touch, width: '100%', maxWidth: 420, borderRadius: Layout.controlRadius, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  action: { minHeight: Layout.touch, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center' },
  error: { ...Typography.caption, color: '#B42318' }, dangerText: { color: '#B42318' }, settings: { padding: Layout.page, paddingBottom: 32, gap: 8 },
  label: { ...Typography.bodyStrong, color: Colors.textRegular, marginTop: 12 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  recovery: { padding: Layout.page, backgroundColor: Colors.background, borderRadius: Layout.cardRadius, gap: 12 },
  code: { ...Typography.section, letterSpacing: 0, fontVariant: ['tabular-nums'], color: Colors.textRegular },
});
