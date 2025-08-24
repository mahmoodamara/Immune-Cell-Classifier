#!/usr/bin/env python3
import sys
import json
import pandas as pd
import numpy as np
import joblib
import warnings
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

print("✅ Script started", file=sys.stderr)
warnings.filterwarnings('ignore')


class ImmuneCellPredictor:
    def __init__(self, model_path=None, signature_path=None):
        self.model_path = model_path or BASE_DIR / 'model.pkl'
        self.signature_path = signature_path or BASE_DIR / 'LM22.txt'
        self.model = None
        self.scaler = None
        self.feature_names = []
        self.cell_types = []
        self.gene_signatures = None

    def load_model(self):
        try:
            if Path(self.model_path).exists():
                print(f"📦 Loading model from {self.model_path}", file=sys.stderr)
                data = joblib.load(self.model_path)
                self.model = data['models']
                self.scaler = data['scaler']
                self.feature_names = data['feature_names']
                self.cell_types = data['cell_types']
                return True
            else:
                print(f"⚠️ Model file {self.model_path} not found — skipping", file=sys.stderr)
                return False
        except Exception as e:
            print(f"❌ Error loading model: {str(e)}", file=sys.stderr)
            return False

    def load_gene_signatures(self):
        try:
            if Path(self.signature_path).exists():
                print(f"📑 Loading gene signatures from {self.signature_path}", file=sys.stderr)
                self.gene_signatures = pd.read_csv(self.signature_path, sep='\t', index_col=0)
                self.cell_types = self.gene_signatures.columns.tolist()
                return True
            else:
                print(f"❌ Gene signature file {self.signature_path} not found", file=sys.stderr)
                return False
        except Exception as e:
            print(f"❌ Error loading gene signatures: {str(e)}", file=sys.stderr)
            return False

    def preprocess_data(self, file_path):
        try:
            print(f"📄 Reading input file: {file_path}", file=sys.stderr)
            data = pd.read_csv(file_path)

            possible_gene_cols = ['Gene', 'gene', 'Gene_Symbol', 'symbol']
            possible_expr_cols = ['Expression', 'expression', 'Value', 'value', 'TPM', 'FPKM']

            gene_col = None
            expr_col = None

            for col in data.columns:
                if col in possible_gene_cols:
                    gene_col = col
                elif col in possible_expr_cols:
                    expr_col = col

            if gene_col is None or expr_col is None:
                if len(data.columns) >= 2:
                    gene_col = data.columns[0]
                    expr_col = data.columns[1]
                else:
                    raise ValueError("CSV must have at least 2 columns (Gene, Expression)")

            print(f"🔎 Using columns: Gene={gene_col}, Expression={expr_col}", file=sys.stderr)

            expression_data = dict(zip(data[gene_col], data[expr_col]))

            for gene in expression_data:
                try:
                    expression_data[gene] = float(expression_data[gene])
                except (ValueError, TypeError):
                    expression_data[gene] = 0.0

            return expression_data

        except Exception as e:
            raise ValueError(f"Error preprocessing data: {str(e)}")

    def predict_with_model(self, expression_data):
        print("⚡ Using ML model", file=sys.stderr)

        input_vector = [expression_data.get(gene, 0.0) for gene in self.feature_names]
        input_scaled = self.scaler.transform([input_vector])

        predictions = {}
        for cell_type, model in self.model.items():
            y_pred = model.predict(input_scaled)[0]
            predictions[cell_type] = max(0, y_pred)

        return predictions

    def calculate_immune_scores(self, expression_data):
        scores = {}

        for cell_type in self.cell_types:
            signature_genes = self.gene_signatures.index
            cell_signature = self.gene_signatures[cell_type]

            total_score = 0
            total_weight = 0

            for gene in signature_genes:
                if gene in expression_data:
                    weight = cell_signature[gene]
                    score = expression_data[gene] * weight
                    total_score += score
                    total_weight += weight

            scores[cell_type] = max(0, total_score / total_weight) if total_weight > 0 else 0

        return scores

    def normalize_scores(self, scores):
        total_score = sum(scores.values())
        if total_score > 0:
            return {cell_type: (score / total_score) * 100 for cell_type, score in scores.items()}
        else:
            return {cell_type: 100 / len(scores) for cell_type in scores.keys()}

    def simplify_cell_types(self, detailed_scores):
        simplified = {
            'CD8+ T cells': 0,
            'CD4+ T cells': 0,
            'B cells': 0,
            'NK cells': 0,
            'Macrophages M1': 0,
            'Macrophages M2': 0,
            'Dendritic cells': 0,
            'Neutrophils': 0
        }

        mapping = {
            'T cells CD8': 'CD8+ T cells',
            'T cells CD4 naive': 'CD4+ T cells',
            'T cells CD4 memory resting': 'CD4+ T cells',
            'T cells CD4 memory activated': 'CD4+ T cells',
            'T cells follicular helper': 'CD4+ T cells',
            'T cells regulatory (Tregs)': 'CD4+ T cells',
            'B cells naive': 'B cells',
            'B cells memory': 'B cells',
            'Plasma cells': 'B cells',
            'NK cells resting': 'NK cells',
            'NK cells activated': 'NK cells',
            'Macrophages M1': 'Macrophages M1',
            'Macrophages M2': 'Macrophages M2',
            'Dendritic cells resting': 'Dendritic cells',
            'Dendritic cells activated': 'Dendritic cells',
            'Neutrophils': 'Neutrophils'
        }

        for detailed_type, simple_type in mapping.items():
            if detailed_type in detailed_scores and simple_type in simplified:
                simplified[simple_type] += detailed_scores[detailed_type]

        return simplified

    def predict(self, file_path):
        try:
            if not self.load_gene_signatures():
                raise Exception("Gene signature file missing")

            model_loaded = self.load_model()
            expression_data = self.preprocess_data(file_path)

            if model_loaded and self.model and self.scaler:
                raw_scores = self.predict_with_model(expression_data)
            else:
                print("⚠️ Skipping ML model — using signature-based scores", file=sys.stderr)
                raw_scores = self.calculate_immune_scores(expression_data)

            normalized_scores = self.normalize_scores(raw_scores)
            simplified_scores = self.simplify_cell_types(normalized_scores)
            final_scores = {cell_type: round(score, 1) for cell_type, score in simplified_scores.items()}

            return final_scores

        except Exception as e:
            raise Exception(f"Prediction failed: {str(e)}")


def main():
    if len(sys.argv) != 2:
        print("❌ Usage: python predict.py <input_csv_file>", file=sys.stderr)
        sys.exit(1)

    input_file = sys.argv[1]

    if not Path(input_file).exists():
        print(f"❌ Error: Input file {input_file} not found", file=sys.stderr)
        sys.exit(1)

    try:
        predictor = ImmuneCellPredictor()
        result = predictor.predict(input_file)

        if result is None:
            print("❌ Error: Prediction failed", file=sys.stderr)
            sys.exit(1)

        print(json.dumps(result, indent=2))

    except Exception as e:
        print(f"❌ Error: {str(e)}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
