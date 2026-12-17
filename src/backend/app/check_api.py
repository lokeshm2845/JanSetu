"""Quick connectivity test for the Param 2 Embedding API.

  docker compose exec backend python -m app.check_api
"""
import numpy as np

from . import db
from .config import settings
from .embeddings import _call_param2, using_param2

if __name__ == "__main__":
    db.init_db()
    if not using_param2():
        raise SystemExit("PARAM_API_KEY is empty. Put it in the .env file at the repo root, then "
                         "run: docker compose up -d --force-recreate backend")
    print(f"Calling {settings.param_api_url} (model={settings.param_model}) ...")
    v = _call_param2(["किसान को फसल बीमा कैसे मिलेगा?", "How do farmers get crop insurance?",
                      "பேருந்து நேரத்துக்கு வரவில்லை"], "check_api")
    v = v / np.linalg.norm(v, axis=1, keepdims=True)
    print(f"OK - dimension {v.shape[1]}")
    print(f"sim(Hindi crop-insurance, English crop-insurance) = {v[0] @ v[1]:.3f}")
    print(f"sim(Hindi crop-insurance, Tamil bus-delay)        = {v[0] @ v[2]:.3f}")
