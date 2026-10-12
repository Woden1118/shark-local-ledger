import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Alert } from '../components/common/AppDialog';

export interface ExportOptions {
  mimeType: string;
  title: string;
  uti: string;
}

export async function exportTextFile(contents: string, filename: string, options: ExportOptions) {
  const fileUri = `${FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(fileUri, contents, { encoding: FileSystem.EncodingType.UTF8 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: options.mimeType,
      dialogTitle: options.title,
      UTI: options.uti,
    });
  } else {
    Alert.alert('已生成文件', fileUri);
  }
}
