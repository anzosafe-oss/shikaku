# Shikaku v0.3.4

Joc static pentru GitHub Pages. Pentru test local, servește folderul `dist` prin HTTP, de exemplu `python3 -m http.server 8000 --directory dist`.

## Publicare

1. Aplică migrarea din `supabase/migrations` în proiectul MyGames. Conectarea folosește conturile existente de email și parolă. Configurația din `dist/cloud.js` folosește cheia publicabilă.
2. Încarcă acest proiect în repository-ul Shikaku, cu `main` ca ramură principală. Selectează GitHub Actions ca sursă pentru Pages și pornește workflow-ul Deploy Shikaku. Fișierele din `dist` sunt publicate direct, inclusiv în subdirectorul unui repository.
3. Verifică autentificarea cu un cont existent. Plasează o formă și schimbă nivelul, apoi verifică progresul într-un al doilea browser autentificat cu același cont.

În modul invitat progresul rămâne în browser. Prima salvare a unui cont fără progres în cloud poate prelua tabla locală. Conturile cu progres existent își încarcă propria salvare.

Pentru o versiune nouă, actualizează același număr în metadatele și resursele din `dist/index.html`, în cache-ul din `dist/sw.js` și în `dist/version.json`. Pe telefon, trage în jos din afara tablei pentru a verifica actualizările.

Pe același domeniu, jocul reutilizează sesiunea MyGames din AI Games. Deconectarea închide sesiunea comună în browser.
