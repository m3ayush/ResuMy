# ResuMy

A Mac app for tailoring one LaTeX resume to many jobs. Every new resume starts as a copy of your base resume, with a code editor on the left and the PDF on the right.

![The ResuMy editor: LaTeX code, PDF preview and layout settings](docs/editor.png)

- **Layout without code:** page size (US Letter or A4), font, text size, margins, spacing, and the order of sections.
- **Fit to one page:** finds the smallest layout changes that bring a long resume back to one page.
- **Job matching:** compares a job description with your resume and suggests skills and rewording. This part is optional and [uses Claude](#connect-claude-optional).
- **Versions:** saves a copy each time you download, so you can go back.
- **ATS check:** shows the text that hiring software can read from your PDF.
- **Plain files:** everything is saved as `.tex` on your Mac, and exported files look the same in Overleaf.

**Contents:** [Install](#install) · [Connect Claude](#connect-claude-optional) · [Use it](#use-it) · [How it works](#how-it-works) · [Privacy](#your-files-and-privacy) · [Fix a problem](#fix-a-problem) · [Update or remove](#update-or-remove) · [Develop](#develop)

## Install

### What you need

| | Needed for |
|---|---|
| A Mac with macOS 13 or newer | Everything. ResuMy doesn't run on Windows or Linux |
| [Node.js](https://nodejs.org) 22.12 or newer | Building the app |
| Git | Downloading the code. If your Mac doesn't have it, it offers to install it the first time you run `git` |
| About 600 MB of free space for LaTeX, plus space for the build tools | Making PDFs |
| [Claude Code](https://code.claude.com/docs/en/setup) and a paid Claude plan | Only the **Match** tab |

There is no ready-made download, so you build the app on your own Mac. You don't need to know how to code.

### Steps

Open **Terminal** (press Cmd+Space and type Terminal), then run these one at a time.

1. Check Node.js. The number should be `v22.12.0` or higher.

   ```sh
   node --version
   ```

2. Download ResuMy and the packages it's built with.

   ```sh
   git clone https://github.com/m3ayush/ResuMy.git
   cd ResuMy
   npm install
   ```

3. Install LaTeX, the program that turns your resume into a PDF. You do this once. It takes 5 to 10 minutes, goes in `~/Library/TinyTeX`, and needs no password.

   ```sh
   ./scripts/setup-latex.sh
   ```

4. Build ResuMy and copy it to your Applications folder.

   ```sh
   npm run install-app
   ```

5. Press Cmd+Space, type **ResuMy** and open it.

You'll see a sample resume. Click **Edit base** and replace its code with your own.

### Will my resume work?

It has to compile with pdfLaTeX, which is Overleaf's usual setting. The **Skills** and **Match** tabs work best with the sample's layout, the popular "Jake's Resume" template:

```latex
\textbf{Programming Languages}{: Python, Java, C++}
\resumeItem{Built a booking site with React and Node.js}
```

## Connect Claude (optional)

Only the **Match** tab uses Claude. Everything else works without it.

ResuMy has no Claude login or API key box of its own. It runs [Claude Code](https://code.claude.com/docs/en/overview), Anthropic's command-line program, which you install and sign in to once with **your own** account.

1. **Get a plan.** You need a paid Claude plan that includes Claude Code, such as Pro or Max. See [Claude's plans](https://claude.com/pricing).

2. **Install Claude Code.** In Terminal:

   ```sh
   curl -fsSL https://claude.ai/install.sh | bash
   ```

   If this fails, see [Anthropic's setup guide](https://code.claude.com/docs/en/setup).

3. **Sign in.** Open a new Terminal window and run the command below. Your browser opens; sign in with the account that has your plan.

   ```sh
   claude auth login
   ```

4. **Check that it works.** This should print `ready` after a few seconds:

   ```sh
   claude -p "Reply with only: ready" --model sonnet
   ```

5. **Try it in ResuMy.** Open a tailored resume (the base has no Match tab), choose **Match**, add a job description and click **Find what to add**. There is nothing to connect inside the app.

### What it costs

Each check counts towards your Claude plan's usage limits, the same limits Claude Code uses. There is no separate API bill, and ResuMy ignores any `ANTHROPIC_API_KEY` set on your Mac. Two exceptions:

- If you've turned on extra paid usage in your Claude settings, checks past your plan's limits can cost money.
- If you signed in to Claude Code with a Claude Console account instead of a plan, checks are billed as API usage.

Anthropic can change how plans count this kind of use, so check its [help center](https://support.claude.com) for the current rules.

## Use it

### Make a resume for a job

1. Click **New resume** and enter the company and role. You get a copy of your base.
2. Edit the code. The preview updates by itself, and changes are saved as you go.
3. Click **Download PDF**. It goes to your Downloads folder.

**Set as base** makes the open resume the starting point for new ones. **Export .tex** saves the code for Overleaf.

### The tabs

| Tab | What it does |
|---|---|
| **Layout** | Page size, font, text size, margins and spacing. Reorder or hide sections |
| **Skills** | Add, rename, reorder and remove skill headings, and move skills between them |
| **Match** | Compare your resume with a job description |
| **Fit** | Get back to one page, with a preview of each option |
| **Versions** | Save a version, or restore an earlier one |
| **ATS** | See what software reads from your PDF. It isn't a score, because every company's system ranks differently |

### Match a job description

![The Match tab suggesting skills, with a quote from the job and one from the resume](docs/match.png)

Upload the job description (PDF, Word, image or text file), drop it on the tab, or paste it. A check usually takes about a minute. The results come in groups:

| Group | What it means |
|---|---|
| **Add to skills** | The job names it and your resume mentions it, but your skills section doesn't list it |
| **The job describes these** | The job asks for it in other words, and your resume shows similar work. You see both quotes |
| **Do you know this?** | The job asks for it, but nothing in your resume shows it. Add it only if you could discuss it in an interview |
| **Reword a bullet** | A bullet that could use the job's own terms |
| **Already there** | Nothing to do |

Nothing changes until you click a button to add it, and you can undo with Cmd+Z in the code. Claude can be wrong, so check that every suggestion is true.

## How it works

ResuMy is an [Electron](https://www.electronjs.org) app: a React interface, plus a Node.js part that handles files and runs other programs on your Mac.

**From code to PDF.** When you edit, ResuMy runs pdfLaTeX on your Mac and shows the PDF it makes. Layout settings are written into the `.tex` file itself, which is why Overleaf gives the same result.

**Fit.** ResuMy compiles your resume with different spacing and margins, and suggests only changes that really came out as one page.

**Match.**

1. macOS reads the text from the job description, including scanned pages.
2. ResuMy sends that text and your resume's sections to Claude Code as one message. Claude gets no tools: it can't open your files or search the web.
3. Claude returns a list of skills and reworded bullets.
4. ResuMy checks the list. A skill must be named in the job description or come with a real quote from it. If there's no real proof in your resume, it goes under **Do you know this?**
5. You choose what to add.

The instructions to Claude are in [`src/main/match.ts`](src/main/match.ts), and the checks are in [`src/shared/match.ts`](src/shared/match.ts).

## Your files and privacy

- Your resumes are in `~/ResuMy`, in your home folder. **Back this folder up**; ResuMy doesn't sync it anywhere.
- Making, editing and downloading resumes happens on your Mac.
- **Match** sends the job description and your resume's sections to Anthropic through your Claude account. It leaves out the heading at the top, where your name, phone and email usually are. Contact details written inside a section are sent.
- Your resumes are kept outside the code folder, so they aren't included if you push your copy of the code to GitHub.

## Fix a problem

| Problem | What to do |
|---|---|
| `node: command not found`, or an error about the Node version | Install the current LTS version from [nodejs.org](https://nodejs.org), then open a new Terminal window |
| "ResuMy is open. Quit it, then run this again." | Quit ResuMy with Cmd+Q, then run `npm run install-app` again |
| There's no PDF, or LaTeX isn't found | Run `./scripts/setup-latex.sh` again, then reopen ResuMy. It's safe to repeat |
| "The LaTeX file … isn't installed" | Run the command shown in the message, then click **Recompile** |
| "Claude Code isn't installed on this Mac" | Follow [Connect Claude](#connect-claude-optional). If you already have it, see the note below |
| "Claude Code is signed out" | Run `claude auth login` in Terminal |
| "You've reached your Claude plan's limit" | Wait for your plan's limit to reset |
| "Claude took too long to answer" | Try again. A check stops after 3 minutes |
| `claude: command not found` | Open a new Terminal window. If it still happens, see [Anthropic's fix](https://code.claude.com/docs/en/troubleshoot-install) |
| Skills can't be added for you | Write the skills section as `\textbf{Heading}{: skill, skill}` |

ResuMy looks for Claude Code in `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`. Run `which claude` to see where yours is. If it's somewhere else, such as an npm install under nvm, use the install command in [Connect Claude](#connect-claude-optional).

## Update or remove

**To update,** quit ResuMy, then run this in the `ResuMy` code folder. Your resumes aren't touched.

```sh
git pull
npm install
npm run install-app
```

**To remove it,** move ResuMy from Applications to the Trash, along with `~/Library/Application Support/ResuMy` and the code folder. Delete `~/Library/TinyTeX` too if nothing else on your Mac uses it. Your resumes stay in `~/ResuMy` until you delete that folder yourself.

## Develop

Quit the installed app first, because only one copy can run at a time. To keep your real resumes out of it, use a test folder:

```sh
RESUMY_HOME=~/ResuMy-test npm run dev
```

Changes to the interface show up straight away. After changing `src/main` or `src/preload`, stop it with Ctrl+C and start it again.

```sh
npm test            # needs LaTeX: compiles real PDFs
npm run typecheck
```

| Folder | What's there |
|---|---|
| `src/main` | Files, LaTeX, fit-to-page search, reading job descriptions, Claude, downloads |
| `src/preload` | The short list of actions the interface may ask for |
| `src/renderer` | The interface |
| `src/shared` | Reading and editing the LaTeX, and checking Claude's answers |
| `resources/base.tex` | The sample resume, used as the base the first time the app opens |
| `scripts` | Installing LaTeX and the app |

| Setting | What it changes |
|---|---|
| `RESUMY_HOME` | Where resumes are kept |
| `RESUMY_DOWNLOADS` | Where PDFs are saved |
| `RESUMY_CLAUDE` | Which `claude` program to run |

If you change the app, don't put real resumes or job descriptions in the code or tests.
