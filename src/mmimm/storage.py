import io
import json
from pathlib import Path
from typing import Protocol


class BlobStorage(Protocol):
    def read(self) -> str: ...

    def write(self, text: str) -> None: ...


class LocalFileStorage:
    def __init__(self, path: str):
        self.path = Path(path)

    def read(self) -> str:
        return self.path.read_text() if self.path.exists() else ""

    def write(self, text: str) -> None:
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text(text)
        tmp.replace(self.path)


class DriveStorage:
    def __init__(self, service_account_json: str, file_id: str):
        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        creds = service_account.Credentials.from_service_account_info(
            json.loads(service_account_json), scopes=["https://www.googleapis.com/auth/drive"]
        )
        self.files = build("drive", "v3", credentials=creds, cache_discovery=False).files()
        self.file_id = file_id

    def read(self) -> str:
        return self.files.get_media(fileId=self.file_id).execute().decode()

    def write(self, text: str) -> None:
        from googleapiclient.http import MediaIoBaseUpload

        media = MediaIoBaseUpload(io.BytesIO(text.encode()), mimetype="application/json")
        self.files.update(fileId=self.file_id, media_body=media).execute()
