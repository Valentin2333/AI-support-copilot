import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
API_DIR = REPO_ROOT / "api"

if str(API_DIR) not in sys.path:
    sys.path.append(str(API_DIR))
