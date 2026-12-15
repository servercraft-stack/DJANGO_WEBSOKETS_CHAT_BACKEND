from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import BinaryIO, Dict, Any, Optional


@dataclass
class StorageResult:
    relative_path: str
    full_path: str
    url: str
    file_size: int
    filename: str


@dataclass
class PhotoStorageResult:
    relative_path: str
    preview_path: str
    blurhash: str
    metadata: Dict[str, Any]
    url: str
    preview_url: str


@dataclass
class VoiceStorageResult:
    relative_path: str
    metadata: Dict[str, Any]
    url: str


class StorageProvider(ABC):

    @abstractmethod
    def save_file(
        self,
        file_data: bytes | BinaryIO,
        subfolder: str,
        filename: Optional[str] = None
    ) -> StorageResult:
        pass

    @abstractmethod
    def get_file(self, relative_path: str) -> bytes:
        pass

    @abstractmethod
    def delete_file(self, relative_path: str) -> bool:
        pass

    @abstractmethod
    def file_exists(self, relative_path: str) -> bool:
        pass

    @abstractmethod
    def get_url(self, relative_path: str) -> str:
        pass

    @abstractmethod
    def save_photo(
        self,
        file_data: bytes | BinaryIO,
        filename: Optional[str] = None
    ) -> PhotoStorageResult:
        pass

    @abstractmethod
    def save_voice_note(
        self,
        file_data: bytes | BinaryIO,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        duration: Optional[float] = None
    ) -> VoiceStorageResult:
        pass
