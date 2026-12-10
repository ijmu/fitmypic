import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        batch: resolve(__dirname, "batch-compress.html"),
        metadataViewer: resolve(__dirname, "image-metadata-viewer.html"),
        sizeChecker: resolve(__dirname, "image-size-checker.html"),
        resize1024: resolve(__dirname, "resize-image-to-1024x1024.html"),
        instagram: resolve(__dirname, "resize-image-for-instagram.html"),
        youtube: resolve(__dirname, "resize-image-for-youtube.html"),
        compressImage: resolve(__dirname, "compress-image.html"),
        compress50: resolve(__dirname, "compress-image-to-50kb.html"),
        compress100: resolve(__dirname, "compress-image-to-100kb.html"),
        imageResizer: resolve(__dirname, "image-resizer.html"),
        removeBackground: resolve(__dirname, "remove-background-from-image.html"),
        passport: resolve(__dirname, "resize-image-for-passport-photo.html"),
        removeC2pa: resolve(__dirname, "remove-c2pa.html"),
      },
    },
  },
});
