# Gymme html

Webová verze Gymme v jednom HTML: https://kakao-atom.github.io/gymme-html/

Navazuje na nativní iOS verzi (soukromý archiv). Data zůstávají v prohlížeči a ve vlastní Google tabulce uživatele, v repu žádná nejsou.

## Vývoj

```bash
npm ci
npm test
npm run build
```

Výstup je jediný soubor `dist/gymme.html`, který funguje i offline. Každý push do `main` spustí testy, sestavení a nasazení na GitHub Pages.
