# Supporting Work

**Project:** Beyond the 9-to-5

**Team:** Ruiming Luo, Yuhan Chi, and Yihan Wang

### Code and Notebooks

GitHub Repository:  
https://github.com/JasperLuo0228/beyond-the-9-to-5

### Data Source

NYC Department of Transportation — 2024 Citywide Mobility Survey (CMS).

- Trip Data: https://data.cityofnewyork.us/d/wgnh-qwsg
- Person Data: https://data.cityofnewyork.us/d/i2im-iqtt

### Data Processing and Reproducibility

We checked survey identifiers and diary completion, reconstructed departure times in Eastern Time, and applied official citywide Trip weights to eligible published Trip records. We also examined linked journey starts and conducted sensitivity analyses using alternative analytical settings.

The notebooks `notebooks/02_preprocessing.ipynb` and `notebooks/03_final_analysis.ipynb` reproduce the main analysis when run in that order, following the repository's setup instructions. The accompanying slide-generation code (`build.py`) and released aggregates (`results.csv`) reproduce the additional figures presented in our slides.

Further methodological details and limitations are documented on our Behind the Data page:  
https://jasperluo0228.github.io/beyond-the-9-to-5/#behind

### Public Project Website

https://jasperluo0228.github.io/beyond-the-9-to-5/
