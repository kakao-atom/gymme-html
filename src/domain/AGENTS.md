# Výpočty a pravidla

Čistá logika bez DOM, každá funkce má test. Skóre, rank, připravenost a odhady maxim jsou 1:1 podle iOS verze, neměň je.

## Kde co je
- `load-grid.js`: které váhy jdou naložit. Kroky náčiní i `UNEVEN_PAIRS_KG` (dvojice jednoruček, které neváží stejně). Změnu vybavení zapiš sem a do `src/seed/AGENTS.md`.
- `weight-planner.js`: cílová váha série. `active-workout.js`: karta tréninku, nápověda a předvyplnění polí.
- `plan-change.js`: výměna, přidání a odebrání cviku, kontrola plánu. `plan-updates.js`: jednorázové změny dodané s novou verzí.

## Pasti
- Váha se do pole dostane víc cestami: cíl, procenta z maxima, minulý výkon. Omezení vah proto patří i do `exerciseHint` a `rowPlaceholders`, ne jen do `load-grid.js`.
- O náčiní rozhoduje název cviku. „Jednoruč“ znamená dvě činky, „Jednou rukou“ jednu.
- „Minule …“ ukazuje skutečný výkon, ten nikdy neupravuj.
- Zvyšuje se jen proti minulému tréninku ve stejné fázi.
