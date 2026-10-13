import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";

export async function saveImageNative(
  data: Uint8Array,
  defaultName: string
): Promise<string | null> {
  const filePath = await save({
    defaultPath: defaultName,
    filters: [
      {
        name: "Image Files",
        extensions: [
          "png",
          "jpg",
          "jpeg",
          "webp",
          "avif",
          "jxl",
          "ico",
          "bmp",
          "tiff",
          "pdf",
        ],
      },
    ],
  });

  if (!filePath) {
    return null;
  }

  await writeFile(filePath, data);
  return filePath;
}
