# Gymme html – rozcestník pro agenty

Úplná pravidla jsou v [CLAUDE.md](CLAUDE.md), přečti je jako první. Podrobnosti jsou vždy u kódu, kterého se týkají:

| Co děláš | Kde číst |
|---|---|
| Měníš cviky, série nebo plán | [src/seed/AGENTS.md](src/seed/AGENTS.md) |
| Měníš váhy, doporučení, výpočty | [src/domain/AGENTS.md](src/domain/AGENTS.md) |
| Měníš ukládání nebo synchronizaci | [src/core/AGENTS.md](src/core/AGENTS.md) |

## Nejkratší cesta ke změně
1. Větev z `main`, úprava, `npm test`, `npm run build`.
2. PR, zelené testy, po souhlasu uživatele merge. Web se nasadí sám, trvá to asi minutu.
3. Uživatel uloží rozdělaný trénink, appku úplně zavře a znovu otevře. Teprve pak má novou verzi.

Počítač uživatele není potřeba. Z cloudu nejde volat `script.google.com`, tabulku jen čti konektorem Google Sheets.

Repo je veřejné: žádná jména, zdravotní údaje, tréninková historie, osobní váhy, odkaz na tabulku ani token.

Když zjistíš něco, co by příště ušetřilo čas, doplň to sem nebo do příslušného `AGENTS.md`.
