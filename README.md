# ResuMy

A Mac app for tailoring one LaTeX resume to many jobs.

- Every new resume starts as a copy of the base. Your files are in `~/ResuMy` as plain `.tex`; back that folder up.
- Layout settings are written into the `.tex` file, so an exported file looks the same in Overleaf.

## Set up

```sh
npm install
./scripts/setup-latex.sh   # LaTeX, once, about 600 MB in ~/Library/TinyTeX
npm run install-app        # build and copy to /Applications; run again after changing the code
```

## Develop

```sh
npm run dev
npm test          # needs LaTeX: compiles real PDFs
npm run typecheck
```

| Folder | What's there |
|---|---|
| `src/main` | Files, LaTeX, fit-to-page search, downloads |
| `src/shared` | Reading and editing settings and sections in LaTeX |
| `src/renderer` | The interface |
| `resources/base.tex` | A sample resume, used as the base the first time the app opens. Replace it in the app with **Edit base** |

`RESUMY_HOME` and `RESUMY_DOWNLOADS` point the app at other folders, for testing.
