import hashlib
import shutil
from copy import copy
from pathlib import Path
from zipfile import ZIP_ZSTANDARD, ZipFile

dist = Path("dist")
archives = sorted(path for path in dist.glob("*.zip") if not path.name.endswith(".zstd.zip"))
if not archives:
	raise SystemExit("No release ZIPs found")

with (dist / "zstd-checksums.txt").open("w", encoding="utf-8", newline="\n") as checksums:
	for archive in archives:
		output = archive.with_suffix(".zstd.zip")
		with ZipFile(archive) as source, ZipFile(output, "w") as target:
			for entry in source.infolist():
				info = copy(entry)
				if not entry.is_dir():
					info.compress_type = ZIP_ZSTANDARD
					info.compress_level = 6
				with source.open(entry) as reader, target.open(info, "w") as writer:
					shutil.copyfileobj(reader, writer)
		with output.open("rb") as stream:
			digest = hashlib.file_digest(stream, "sha256").hexdigest()
		print(f"{digest}  {output.name}", file=checksums)
