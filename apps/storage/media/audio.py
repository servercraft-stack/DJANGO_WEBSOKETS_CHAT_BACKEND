import io
import mimetypes
import struct
from typing import Dict, Any, Optional
import mutagen


class AudioMetadataExtractor:

    @staticmethod
    def _detect_mime_type(audio_bytes: bytes, filename: Optional[str] = None) -> str:
        if filename:
            mime, _ = mimetypes.guess_type(filename)
            if mime and mime.startswith('audio/'):
                return mime

        if len(audio_bytes) >= 4:
            if audio_bytes.startswith(b'RIFF') and len(audio_bytes) > 8 and audio_bytes[8:12] == b'WAVE':
                return 'audio/wav'
            if audio_bytes.startswith(b'OggS'):
                return 'audio/ogg'
            if audio_bytes.startswith(b'\x1a\x45\xdf\xa3'):
                return 'audio/webm'
            if audio_bytes.startswith(b'ID3') or audio_bytes.startswith(b'\xff\xfb') or audio_bytes.startswith(b'\xff\xf3') or audio_bytes.startswith(b'\xff\xf2'):
                return 'audio/mpeg'
            if len(audio_bytes) >= 12 and audio_bytes[4:8] == b'ftyp':
                return 'audio/mp4'

        return 'audio/webm'

    @staticmethod
    def _parse_wav_duration(audio_bytes: bytes) -> Optional[float]:
        try:
            if len(audio_bytes) >= 44 and audio_bytes[:4] == b'RIFF' and audio_bytes[8:12] == b'WAVE':
                channels = struct.unpack_from('<H', audio_bytes, 22)[0]
                sample_rate = struct.unpack_from('<I', audio_bytes, 24)[0]
                bits_per_sample = struct.unpack_from('<H', audio_bytes, 34)[0]
                data_size = len(audio_bytes) - 44
                if channels > 0 and sample_rate > 0 and bits_per_sample > 0:
                    bytes_per_second = sample_rate * channels * (bits_per_sample // 8)
                    if bytes_per_second > 0:
                        return round(data_size / bytes_per_second, 2)
        except Exception:
            pass
        return None

    @classmethod
    def extract_metadata(
        cls,
        audio_bytes: bytes,
        filename: Optional[str] = None,
        provided_mime: Optional[str] = None,
        provided_duration: Optional[float] = None
    ) -> Dict[str, Any]:
        file_size = len(audio_bytes)
        mime_type = provided_mime or cls._detect_mime_type(audio_bytes, filename)
        duration = provided_duration

        if duration is None:
            try:
                audio_file = mutagen.File(io.BytesIO(audio_bytes))
                if audio_file is not None and getattr(audio_file, 'info', None) is not None:
                    duration = round(float(getattr(audio_file.info, 'length', 0.0)), 2)
            except Exception:
                pass

        if duration is None and mime_type == 'audio/wav':
            duration = cls._parse_wav_duration(audio_bytes)

        if duration is None or duration <= 0:
            duration = 0.0

        return {
            'duration': duration,
            'mime_type': mime_type,
            'file_size': file_size,
        }
