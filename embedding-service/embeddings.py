"""Thin wrapper around a sentence-transformers model, loaded once and reused."""
import logging
import os

logger = logging.getLogger(__name__)

MODEL_NAME = os.getenv("EMBEDDING_MODEL_NAME", "all-MiniLM-L6-v2")

_model = None


def load_model():
    """Load the model on first call and cache it. Raises if loading fails."""
    global _model
    if _model is None:
        # Imported lazily: it pulls in torch, which is slow and not needed for tests.
        from sentence_transformers import SentenceTransformer

        logger.info("Loading sentence-transformer model: %s", MODEL_NAME)
        _model = SentenceTransformer(MODEL_NAME)
        logger.info("Model '%s' loaded.", MODEL_NAME)
    return _model


def is_model_loaded() -> bool:
    return _model is not None


def get_embedding(text: str) -> list[float]:
    """Return the embedding for `text`. Raises ValueError for empty input."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Text must be a non-empty string.")
    vector = load_model().encode(text, convert_to_tensor=False)
    return [float(x) for x in vector]


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    vec = get_embedding("This is a test sentence for the JobSense embedding service.")
    print(f"Dimension: {len(vec)}; first values: {vec[:5]}")
