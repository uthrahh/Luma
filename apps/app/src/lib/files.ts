import { getDocumentAsync } from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { Platform } from "react-native";

/** Save text as a file: a download on web, the share sheet on the phone (save to Drive, Files, etc.). */
export async function saveTextFile(name: string, text: string, mimeType = "application/json"): Promise<void> {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  await shareAsync(file.uri, { mimeType, dialogTitle: name, UTI: "public.json" });
}

/** Let the user pick a JSON file and parse it. Returns null if they cancel. */
export async function pickJsonFile(): Promise<unknown | null> {
  const result = await getDocumentAsync({
    type: ["application/json", "text/plain", "*/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const text = Platform.OS === "web" && asset.file ? await asset.file.text() : await new File(asset.uri).text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
}
