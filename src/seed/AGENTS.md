# Plán a cviky

Živý plán je v Google tabulce, tady je jen výchozí plán a fronta změn. **Změny živého plánu patří do `plan-updates.js`**, ne do `program-rows.js`. Postup krok za krokem je v kořenovém `CLAUDE.md`, část „Postup přes GitHub“.

## Pasti
- Záznam se použije jen jednou. Nasazený neupravuj, přidej nový s novým `id`.
- Kroky běží po řadě přes všechny čekající záznamy. Název v `name` musí platit až po předchozích krocích.
- Krok s neexistujícím cvikem se tiše vynechá. Vždy spusť `tools/plan.mjs preview` a hledej PŘESKOČENO.
- Cvik v supersérii neodebírej přes `remove`, jen ho vyměň přes `to`.
- `perSide` píše „/noha“ jen u partií nohou, jinak „/ruka“. U břicha a zad dej počet na stranu do poznámky.
- Cvik bez závaží musí mít v názvu „Vlastní váha“, výjimkou jsou výdrže na čas.
- Přejmenování cviku přeruší jeho historii a cílové váhy. Když jde jen o jiné provedení, změň raději poznámku.

## Vybavení posilovny
- Jednoručky, velká činka, EZ činka, stojan na dřepy s jištěním, kruhy, hrazda, bradla, lano na vlny.
- Dvojice jednoruček 25 kg neváží stejně (rozdíl asi 3 kg). Pro obě ruce ji nepoužívej, jednou rukou ano.
- Jeden stroj: kladky, nebo multipres.
- Předkopávání a zakopávání jen provizorně přes kladku, v jednom tréninku jen jedno z nich.
- Leg press unese nejvýš asi 70–90 kg. Těžší práce patří do dřepu nebo multipresu.
- Lýtka: základ je multipres v náklonu s rovným tělem. Pro změnu oslí výpony, jednoručky nebo velká činka.

## Zásady plánu
- Čtyři týdny dokola: pondělí hrudník, úterý nohy, čtvrtek ramena, pátek záda.
- Bench, dřep, mrtvý tah a tlak nad hlavu se nemění, aby byl vidět posun ve vahách. Obměňují se doplňky.
- Břicho: pondělí a čtvrtek předek nebo spodek, úterý a pátek boky.
- Vlny s lanem jednou týdně, nikdy v odpočinkový den (`deload`).
- Úterý a pátek začínají rozhýbáním spodních zad.
- Celý trénink se má vejít do 2 hodin.
