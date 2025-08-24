#!/usr/bin/env python3
"""
Immune Cell Classifier - Training Script
Trains a RandomForest model on synthetic immune cell profiles based on LM22 signatures
"""

import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import mean_squared_error, r2_score
from sklearn.preprocessing import StandardScaler
import warnings
from pathlib import Path

warnings.filterwarnings('ignore')


class ImmuneCellTrainer:
    def __init__(self, signature_path='LM22.txt'):
        self.signature_path = signature_path
        self.gene_signatures = None
        self.model = None
        self.scaler = None
        self.feature_names = None
        self.cell_types = []

    def load_lm22_signatures(self):
        """Load LM22 gene signatures from file"""
        if Path(self.signature_path).exists():
            try:
                self.gene_signatures = pd.read_csv(self.signature_path, sep='\t', index_col=0)
                self.cell_types = self.gene_signatures.columns.tolist()
                print(f"✅ Loaded LM22 from {self.signature_path} with {len(self.cell_types)} cell types.")
            except Exception as e:
                raise ValueError(f"❌ Error loading LM22 file: {e}")
        else:
            raise FileNotFoundError(f"❌ LM22 file {self.signature_path} not found.")

    def generate_training_data(self, n_samples=1000):
        """Generate synthetic training data based on gene signatures"""
        print(f"🧪 Generating {n_samples} training samples...")

        features = []
        targets = []

        np.random.seed(42)

        for _ in range(n_samples):
            proportions = np.random.dirichlet(np.ones(len(self.cell_types))) * 100
            expression_profile = np.zeros(len(self.gene_signatures.index))

            for i, cell_type in enumerate(self.cell_types):
                cell_signature = self.gene_signatures[cell_type].values
                expression_profile += cell_signature * (proportions[i] / 100)

            noise = np.random.normal(0, 0.1, len(expression_profile))
            expression_profile += noise
            expression_profile = np.maximum(expression_profile, 0)

            features.append(expression_profile)
            targets.append(proportions)

        return np.array(features), np.array(targets)

    def train_model(self, X_train, y_train):
        """Train RandomForest model"""
        print("🧠 Training RandomForest model...")

        self.feature_names = self.gene_signatures.index.tolist()
        self.scaler = StandardScaler()
        X_train_scaled = self.scaler.fit_transform(X_train)
        self.model = {}

        for i, cell_type in enumerate(self.cell_types):
            print(f"🔬 Training model for {cell_type}...")
            rf = RandomForestRegressor(n_estimators=100, max_depth=10, random_state=42, n_jobs=-1)
            rf.fit(X_train_scaled, y_train[:, i])
            self.model[cell_type] = rf
            cv_scores = cross_val_score(rf, X_train_scaled, y_train[:, i], cv=5)
            print(f"{cell_type} CV R² score: {cv_scores.mean():.3f} ± {cv_scores.std():.3f}")

    def evaluate_model(self, X_test, y_test):
        """Evaluate model performance"""
        print("\n📊 Evaluating model performance...")
        X_test_scaled = self.scaler.transform(X_test)
        results = {}
        predictions = np.zeros_like(y_test)

        for i, cell_type in enumerate(self.cell_types):
            y_pred = self.model[cell_type].predict(X_test_scaled)
            predictions[:, i] = y_pred
            mse = mean_squared_error(y_test[:, i], y_pred)
            r2 = r2_score(y_test[:, i], y_pred)
            results[cell_type] = {'MSE': mse, 'R²': r2}
            print(f"{cell_type}: MSE={mse:.3f}, R²={r2:.3f}")

        overall_mse = mean_squared_error(y_test, predictions)
        overall_r2 = r2_score(y_test, predictions)
        print(f"\n✅ Overall: MSE={overall_mse:.3f}, R²={overall_r2:.3f}")
        return results

    def save_model(self, model_path='model.pkl'):
        """Save trained model and scaler"""
        model_data = {
            'models': self.model,
            'scaler': self.scaler,
            'feature_names': self.feature_names,
            'cell_types': self.cell_types
        }
        joblib.dump(model_data, model_path)
        print(f"💾 Model saved to {model_path}")

    def train_full_pipeline(self, n_samples=1000, test_size=0.2):
        """Full training pipeline"""
        print("🚀 Starting immune cell classifier training pipeline...")
        self.load_lm22_signatures()
        X, y = self.generate_training_data(n_samples)
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size, random_state=42)
        print(f"📦 Training set: {X_train.shape[0]} samples")
        print(f"🧪 Test set: {X_test.shape[0]} samples")
        print(f"🧬 Features: {X_train.shape[1]} genes")
        self.train_model(X_train, y_train)
        self.evaluate_model(X_test, y_test)
        self.save_model()
        print("\n✅ Training completed successfully!")


def main():
    print("Immune Cell Classifier - Training Script")
    print("=" * 50)
    trainer = ImmuneCellTrainer()
    trainer.train_full_pipeline(n_samples=2000)
    print("\n📈 Training complete. You can now use predict.py to analyze gene expression data.")


if __name__ == "__main__":
    main()
