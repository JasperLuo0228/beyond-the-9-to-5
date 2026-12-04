# When do New Yorkers travel?

The 2024 CMS shows different departure patterns by day, mode, and employment. The main results use official citywide Trip weights on **109,464 published records from 3,349 respondents**. The separate sample comparison counts **75,210 linked journey starts from 3,360 respondents**, once per linked ID. Percentages describe departure activity within the named group. They do not estimate the share of people traveling or the total volume of travel in NYC. [Preprocessing and population scope](journey_weight_validation.md#phase-2-preprocessing-decisions)

| Weighted published-record group | AM peak | PM peak | Daily peak | Off-peak |
| --- | --- | --- | --- | ---: |
| Weekday | 08:00 | 17:00 | 17:00 | 56.7% |
| Weekend | 09:00 | 16:00 | 15:00 | 68.1% |
| Walking | 08:00 | 17:00 | 17:00 | 59.9% |
| Public transit | 08:00 | 17:00 | 17:00 | 54.1% |
| Private vehicle | 09:00 | 16:00 | 14:00 | 63.7% |
| Full-time | 08:00 | 17:00 | 17:00 | 55.6% |
| Not employed, not seeking | 09:00 | 16:00 | 14:00 | 65.8% |

All times are Eastern. AM is 07:00–09:59, PM is 16:00–18:59, and midday is 10:00–15:59. Off-peak includes midday and every other hour outside both rush windows. AM and PM peaks are the maxima within their windows. The results table preserves ties.

## RQ1. Weekend departures are more concentrated at midday

The off-peak share is **11.4 percentage points higher on weekends**. Midday accounts for **47.5%** of weekend versus **37.7%** of weekday weighted departures. The weekday AM rush share is 20.0%, versus 10.9% on weekends. The corresponding PM shares are 23.3% and 21.0%. The weekend's 15:00 daily peak falls outside its PM rush window. [Figure 1](../outputs/figures/final/01_weekday_weekend.png)

## RQ2. Transit is more concentrated in rush windows than the other major modes

Public transit's **54.1% off-peak share** is below Walking (59.9%) and Private vehicle (63.7%). Its most common departure hour is **17:00**, while private vehicles peak at **14:00**. The three modes all have higher off-peak shares on weekends. Mode composition answers a different question. Public transit represents its highest share of departures within an hour at **06:00 (37.2%)**, even though more transit departures occur at 17:00. The analysis retains all seven mode groups, including 1,159 published records and 1,132 linked journeys with unknown mode. The notebook documents the full mode crosswalk. [Figure 2](../outputs/figures/final/02_mode_profiles.png) · [Figure 3](../outputs/figures/final/03_mode_composition.png) · [Figure 4](../outputs/figures/final/04_mode_offpeak.png)

## RQ3. Full-time workers have the lowest off-peak share among the five focal groups

The weighted all-day off-peak share is **55.6%** for full-time workers and **65.8%** for people not employed and not seeking work. The gap grows from **10.3 points overall to 14.0 on weekdays**, then reverses on weekends (68.5% vs. 66.9%). The latter group also has a higher weekday off-peak share within Public transit (64.5% vs. 46.1%), Walking (65.8% vs. 52.2%), and Private vehicle (65.7% vs. 58.1%). The direction holds in each of those weekday modes in the unweighted linked sample. Employment is a descriptive association. The figures show five focal groups. On-leave workers (1,283 rows, 45 respondents) and unpaid volunteers/interns (616 rows, 23 respondents) remain in the tables. [Figure 5](../outputs/figures/final/05_employment_heatmap.png) · [Figure 6](../outputs/figures/final/06_employment_offpeak.png)

## What survives sensitivity checks

Weekend off-peak share exceeds weekday share, Walking exceeds Public transit, and the overall gap between people not employed and not seeking and full-time workers stays positive in all six plotted scenarios. Weekend daily peak shifts from **15:00** under the official row weights to **12:00** in unweighted linked starts and **11:00** with candidate first-component weights. Private vehicle ranks above Walking by off-peak share in the weighted row results, and the order reverses in the unweighted linked sample. On 74,969 fully matched underlying journeys, counting journey starts instead of all 109,444 eligible components raises overall unweighted off-peak share from **58.3% to 61.3%**. With the same positive-weight journey sample, weighting self-employed weekday transit starts changes its off-peak share by **−11.8 points** (119 respondents). No official linked-trip weight is available. Diary length and repeated observations limit sample generalization, and some linked starts inherit a synthetic access timestamp. [Figure 7](../outputs/figures/final/07_sensitivity.png) · [Executed notebook](../notebooks/03_final_analysis.ipynb) · [Consolidated results](../outputs/tables/final_results.csv)
