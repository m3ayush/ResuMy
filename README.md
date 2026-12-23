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

## Match a job description

The **Match** tab compares a job description (PDF, Word, image or pasted text) with your resume, using [Claude Code](https://claude.com/claude-code) on your Mac and your own Claude plan. Install it and sign in once by running `claude` in Terminal. Everything else works without it.

Files are read on your Mac by macOS itself, including scanned pages. It sends the job description's text and the resume's sections, never the heading with your phone and email. Claude only suggests: `src/shared/match.ts` drops anything the resume doesn't back up, and nothing changes until you click Add.

## Skill headings

The **Skills** tab adds, renames, reorders and removes headings in the skills section, and moves skills between them. It needs lines written as `\textbf{Heading}{: skill, skill}`.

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

`RESUMY_HOME` and `RESUMY_DOWNLOADS` point the app at other folders, and `RESUMY_CLAUDE` at another `claude` program, for testing.
