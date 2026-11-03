# Archery Hub – landing

Sito pubblicato su **https://archeryhub.it** (Netlify, cartella `dist/`).

## Come è fatto

- Le pagine sorgente sono i file `00-home.html`, `01-societa.html`, … nella radice:
  si modificano qui (anche da AFAI). Ogni pagina contiene le sue traduzioni.
- `dist/` è il sito pubblicato, **generato** dalle pagine sorgente: una pagina
  per lingua (`/societa`, `/en/societa`, `/de/societa`…), con canonical,
  hreflang, anteprime social, dati strutturati, `sitemap.xml` e `robots.txt`.
  Non va modificata a mano.

## Dopo ogni modifica alle pagine

```sh
cd tools
npm install          # solo la prima volta
npm run build        # rigenera dist/
npm run build:og     # anche le immagini di anteprima (serve Google Chrome)
```

Poi commit e push: Netlify pubblica `dist/` così com'è.

Un testo italiano nuovo o cambiato, senza traduzione nelle pagine sorgente,
compare in italiano anche nelle altre lingue: `npm run build` lo segnala.
