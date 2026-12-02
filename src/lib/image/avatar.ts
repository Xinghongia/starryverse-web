const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const TARGET_SIZE = 512;

export interface PreparedAvatar {
  dataUrl: string;
  size: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张图片无法解码，换一张试试'));
    };
    image.src = url;
  });
}

function isImageBitmap(
  source: ImageBitmap | HTMLImageElement,
): source is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap;
}

function imageSourceSize(source: ImageBitmap | HTMLImageElement): {
  width: number;
  height: number;
} {
  if (isImageBitmap(source)) {
    return { width: source.width, height: source.height };
  }
  return {
    width: source.naturalWidth || source.width,
    height: source.naturalHeight || source.height,
  };
}

export async function prepareAvatar(file: File): Promise<PreparedAvatar> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('原图不能超过 15 MB');
  }

  let source: ImageBitmap | HTMLImageElement;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('no bitmap');
    source = await createImageBitmap(file, {
      imageOrientation: 'from-image',
    });
  } catch {
    try {
      source = await loadImage(file);
    } catch {
      throw new Error('这张图片无法解码，换一张试试（HEIC 请先转成 JPG）');
    }
  }

  const { width, height } = imageSourceSize(source);
  if (!width || !height) {
    if (isImageBitmap(source)) source.close();
    throw new Error('这张图片尺寸不正确');
  }
  const shortSide = Math.min(width, height);
  const size = Math.min(TARGET_SIZE, shortSide);
  const sx = Math.max(0, (width - shortSide) / 2);
  const sy = Math.max(0, (height - shortSide) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) {
    if (isImageBitmap(source)) source.close();
    throw new Error('浏览器无法处理这张图片');
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source as CanvasImageSource,
    sx,
    sy,
    shortSide,
    shortSide,
    0,
    0,
    size,
    size,
  );
  if (isImageBitmap(source)) source.close();

  let dataUrl = canvas.toDataURL('image/webp', 0.85);
  if (!dataUrl.startsWith('data:image/webp')) {
    // 不支持 WebP 编码的浏览器退回 PNG；服务端也接受 PNG。
    dataUrl = canvas.toDataURL('image/png');
  }
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('浏览器无法导出头像');
  }
  return { dataUrl, size };
}
