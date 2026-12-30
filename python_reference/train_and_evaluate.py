"""
SafeGuard - Companion Python (scikit-learn) Training & Evaluation Script

Uses a hybrid FeatureUnion of word (1-2) and char_wb (3-5) TF-IDF features
with LinearSVC on the exact same local CSV datasets in ../ml_datasets/.
"""

from pathlib import Path
import json
import pandas as pd
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix


def normalize_text(text: str) -> str:
    return " ".join(str(text).strip().lower().split())


def train_model(csv_path: Path, output_dir: Path, task_name: str, seed: int) -> dict:
    df = pd.read_csv(csv_path)
    df["norm"] = df["text"].apply(normalize_text)
    raw_count = len(df)
    df = df.drop_duplicates(subset=["norm"]).reset_index(drop=True)

    X_train, X_test, y_train, y_test = train_test_split(
        df["text"],
        df["label"],
        test_size=0.25,
        random_state=seed,
        stratify=df["label"],
    )

    pipeline = Pipeline([
        ("features", FeatureUnion([
            ("word", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, smooth_idf=True, max_features=3000)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, smooth_idf=True, min_df=2, max_features=3500)),
        ])),
        ("clf", LinearSVC(C=1.0, random_state=seed)),
    ])

    pipeline.fit(X_train, y_train)
    preds = pipeline.predict(X_test)
    tn, fp, fn, tp = confusion_matrix(y_test, preds).ravel()

    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, output_dir / f"{task_name}_hybrid_linearsvc.joblib")

    return {
        "task": task_name,
        "raw_rows": raw_count,
        "unique_rows": len(df),
        "train_count": len(X_train),
        "test_count": len(X_test),
        "accuracy": round(float(accuracy_score(y_test, preds)) * 100, 2),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)) * 100, 2),
        "recall": round(float(recall_score(y_test, preds, zero_division=0)) * 100, 2),
        "f1_score": round(float(f1_score(y_test, preds, zero_division=0)) * 100, 2),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    datasets_dir = root / "ml_datasets"
    out_dir = Path(__file__).resolve().parent / "models"

    results = {
        "scam": train_model(datasets_dir / "scam_messages.csv", out_dir, "scam", 42),
        "cyberbullying": train_model(datasets_dir / "cyberbullying_messages.csv", out_dir, "cyberbullying", 84),
    }

    (out_dir / "python_metrics.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
