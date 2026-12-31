# Ukládání a synchronizace

Data jsou v prohlížeči a v Google tabulce. Tabulku mění víc zařízení, proto se slučuje po záznamech (`merge.js`).

## Pasti
- Stav nikdy neměň na místě. `store.update` posune čas změny, `store.replace` ne.
- Program se slučuje jako celek: při souběžné úpravě na dvou zařízeních zůstane jen jedna verze.
- Změny plánu z nové verze provede jen telefon vlastníka, až po synchronizaci a mimo rozdělaný trénink (`updatePlan` v `src/main.js`).
- „Neaktualizovalo se“ skoro vždy znamená rozdělaný trénink nebo appku, která se úplně nezavřela. Ověř ve „Stavu“ `flags["planUpdate:<id>"]`.
- `crypto.randomUUID` funguje jen přes https. Při zkoušení v prohlížeči proto nepoužívej http adresu.
- Synchronizaci zkoušej proti skutečnému skriptu: `test/support/sheet.js`.
