import React, { useState, useSyncExternalStore } from 'react';
import {
  AlertButton,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Colors } from '../../constants/theme';

type PromptButton = Omit<AlertButton, 'onPress'> & { onPress?: (text: string) => void };
type DialogState = {
  id: number;
  title: string;
  message: string;
  buttons: PromptButton[];
  prompt: boolean;
};

let nextId = 0;
let activeDialog: DialogState | null = null;
const pendingDialogs: DialogState[] = [];
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function show(title: string, message: string, buttons: PromptButton[], prompt: boolean) {
  const dialog = { id: ++nextId, title, message, buttons, prompt };
  if (activeDialog) pendingDialogs.push(dialog);
  else activeDialog = dialog;
  notify();
}

function dismiss() {
  activeDialog = pendingDialogs.shift() ?? null;
  notify();
}

// React Native Web's Alert is a no-op. Keep the call sites identical to iOS,
// including nested confirmation dialogs and the delete/undo action sequence.
export const Alert = {
  alert(title: string, message = '', buttons?: AlertButton[]) {
    const actions = buttons?.length
      ? buttons.map((button) => ({ ...button, onPress: () => button.onPress?.() }))
      : [{ text: '确定' }];
    show(title, message, actions, false);
  },
  prompt(title: string, message: string, buttons: PromptButton[], type = 'plain-text') {
    show(title, message, buttons, type === 'plain-text');
  },
};

function DialogContent({ dialog }: { dialog: DialogState }) {
  const [text, setText] = useState('');
  const cancel = () => {
    const button = dialog.buttons.find((item) => item.style === 'cancel');
    dismiss();
    button?.onPress?.(text);
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={cancel}>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{dialog.title}</Text>
          <ScrollView style={styles.content}>
            <Text style={styles.message}>{dialog.message}</Text>
            {dialog.prompt ? (
              <TextInput
                value={text}
                onChangeText={setText}
                accessibilityLabel={dialog.title}
                placeholder={dialog.title.includes('JSON') ? '粘贴 JSON 备份内容' : '请输入名称'}
                multiline={dialog.title.includes('JSON')}
                autoFocus
                style={[styles.input, dialog.title.includes('JSON') && styles.multilineInput]}
              />
            ) : null}
          </ScrollView>
          <View style={styles.buttons}>
            {dialog.buttons.map((button, index) => (
              <TouchableOpacity
                key={index}
                accessibilityRole="button"
                accessibilityLabel={button.text || '确定'}
                style={[styles.button, button.style === 'cancel' && styles.cancelButton]}
                onPress={() => {
                  dismiss();
                  button.onPress?.(text);
                }}
              >
                <Text style={[styles.buttonText, button.style === 'destructive' && styles.destructiveText]}>
                  {button.text || '确定'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function AppDialogHost() {
  const dialog = useSyncExternalStore(subscribe, () => activeDialog, () => null);
  return dialog ? <DialogContent key={dialog.id} dialog={dialog} /> : null;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' },
  card: { width: '100%', maxWidth: 440, maxHeight: '90%', backgroundColor: Colors.cardBackground, borderRadius: 16, padding: 20 },
  title: { fontSize: 18, fontWeight: '700', color: Colors.textDark, marginBottom: 12 },
  content: { flexGrow: 0 },
  message: { fontSize: 15, lineHeight: 23, color: Colors.textRegular },
  input: { marginTop: 16, borderWidth: 1, borderColor: Colors.borderRegular, borderRadius: 8, padding: 12, fontSize: 16, color: Colors.textDark },
  multilineInput: { minHeight: 140, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20 },
  button: { flexGrow: 1, minWidth: 80, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 8, alignItems: 'center', backgroundColor: Colors.primaryYellow },
  cancelButton: { backgroundColor: Colors.background },
  buttonText: { fontSize: 15, fontWeight: '600', color: Colors.textDark },
  destructiveText: { color: Colors.dangerRed },
});
