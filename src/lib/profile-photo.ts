export interface PreparedProfilePhoto {
  base64: string;
  contentType: "image/jpeg";
  fileName: string;
  previewUrl: string;
}

const MAX_SOURCE_PHOTO_SIZE = 10 * 1024 * 1024;
const MAX_OPTIMIZED_PHOTO_SIZE = 900 * 1024;

export async function prepareProfilePhoto(file: File): Promise<PreparedProfilePhoto> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size > MAX_SOURCE_PHOTO_SIZE) {
    throw new Error("Choose an image smaller than 10 MB.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare this photo.");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let optimizedPhoto: Blob | null = null;
    for (const quality of [0.84, 0.74, 0.64]) {
      optimizedPhoto = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", quality);
      });
      if (!optimizedPhoto) throw new Error("Your browser could not prepare this photo.");
      if (optimizedPhoto.size <= MAX_OPTIMIZED_PHOTO_SIZE) break;
    }

    if (!optimizedPhoto || optimizedPhoto.size > MAX_OPTIMIZED_PHOTO_SIZE) {
      throw new Error("This photo is still too large after optimization. Try a smaller image.");
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") resolve(reader.result);
        else reject(new Error("Your browser could not read this photo."));
      };
      reader.onerror = () => reject(new Error("Your browser could not read this photo."));
      reader.readAsDataURL(optimizedPhoto);
    });
    const separator = dataUrl.indexOf(",");
    if (separator < 0) throw new Error("Your browser returned an invalid photo.");

    return {
      base64: dataUrl.slice(separator + 1),
      contentType: "image/jpeg",
      fileName: file.name,
      previewUrl: URL.createObjectURL(optimizedPhoto),
    };
  } finally {
    bitmap.close();
  }
}
