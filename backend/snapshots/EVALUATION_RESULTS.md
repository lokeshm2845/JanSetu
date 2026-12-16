# JanSetu evaluation results

Model: `param2:param2-embedding` · computed 2026-12-16T15:48:05.722464+00:00 · 2.63 s

## 1. Scheme search (55 questions, 55 cross-lingual)

| System | hit@1 | hit@3 | hit@5 | MRR |
|---|---|---|---|---|
| Param 2 Embedding (full index) | 90.9% | 100.0% | 100.0% | 0.955 |
| Param 2 Embedding (regional-language passages only) | 89.1% | 100.0% | 100.0% | 0.942 |
| Keyword search baseline (TF-IDF) | 23.6% | 25.5% | 25.5% | 0.245 |

| Question language | n | Param 2 hit@3 | Keyword hit@3 |
|---|---|---|---|
| bn | 5 | 100.0% | 0.0% |
| en | 7 | 100.0% | 100.0% |
| gu | 4 | 100.0% | 0.0% |
| hi | 7 | 100.0% | 0.0% |
| hinglish | 6 | 100.0% | 83.3% |
| kn | 4 | 100.0% | 0.0% |
| ml | 3 | 100.0% | 0.0% |
| mr | 5 | 100.0% | 20.0% |
| or | 2 | 100.0% | 0.0% |
| pa | 3 | 100.0% | 33.3% |
| ta | 5 | 100.0% | 0.0% |
| te | 4 | 100.0% | 0.0% |

## 2. Complaint routing (40 complaints, 10 departments, 5 examples each)

* Accuracy: **97.5%**
* Accuracy on auto-routed complaints: **100.0%** (2 low-margin complaints sent to an officer, margin < 0.016)

| Language | n | Accuracy |
|---|---|---|
| bn | 3 | 66.7% |
| en | 10 | 100.0% |
| gu | 4 | 100.0% |
| hi | 9 | 100.0% |
| kn | 2 | 100.0% |
| ml | 1 | 100.0% |
| mr | 4 | 100.0% |
| pa | 1 | 100.0% |
| ta | 4 | 100.0% |
| te | 2 | 100.0% |

## 3. Repeat detection (20 repeats, 20 new complaints)

* Threshold (calibrated): 0.856
* Precision **90.0%**, recall **90.0%**, F1 **90.0%** (TP 18, FP 2, FN 2)
* Mean similarity of true repeats: 0.922; mean top similarity of new complaints: 0.772
