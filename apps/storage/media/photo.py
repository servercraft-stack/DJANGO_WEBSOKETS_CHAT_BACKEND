import io
from typing import Tuple, Dict, Any
from PIL import Image, ImageOps
import blurhash


class PhotoPreviewEngine:

    @staticmethod
    def _open_image(image_bytes: bytes) -> Image.Image:
        image = Image.open(io.BytesIO(image_bytes))
        image = ImageOps.exif_transpose(image)
        return image

    @classmethod
    def generate_thumbnail(
        cls,
        image_bytes: bytes,
        max_size: Tuple[int, int] = (200, 200),
        output_format: str = 'WEBP'
    ) -> Tuple[bytes, int, int]:
        image = cls._open_image(image_bytes)
        if image.mode in ('RGBA', 'LA') and output_format.upper() in ('JPEG', 'JPG'):
            background = Image.new('RGB', image.size, (255, 255, 255))
            background.paste(image, mask=image.split()[-1])
            image = background
        elif image.mode not in ('RGB', 'RGBA'):
            image = image.convert('RGB')

        image.thumbnail(max_size, Image.Resampling.LANCZOS)
        thumb_width, thumb_height = image.size

        output_buffer = io.BytesIO()
        image.save(output_buffer, format=output_format, quality=85, method=6)
        return output_buffer.getvalue(), thumb_width, thumb_height

    @classmethod
    def generate_blurhash(
        cls,
        image_bytes: bytes,
        x_components: int = 4,
        y_components: int = 3
    ) -> str:
        image = cls._open_image(image_bytes)
        if image.mode != 'RGB':
            image = image.convert('RGB')

        image.thumbnail((100, 100), Image.Resampling.BILINEAR)
        try:
            hash_str = blurhash.encode(image, x_components=x_components, y_components=y_components)
            return hash_str
        except Exception:
            return "LEHLk~WB2yk8pyo0adR*.7kCMdnj"

    @classmethod
    def extract_metadata(cls, image_bytes: bytes) -> Dict[str, Any]:
        image = cls._open_image(image_bytes)
        width, height = image.size
        format_name = (image.format or 'UNKNOWN').lower()
        return {
            'width': width,
            'height': height,
            'format': format_name,
            'mode': image.mode,
            'file_size': len(image_bytes),
        }
