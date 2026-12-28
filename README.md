# Free PDF

Put PDFs, photos and iPhone photos on one table, sort the pages, write on them, sign, and save one PDF.

**[Open the app](https://alithm.dev/pdf/)** in the browser, on a computer or a phone, or **[download it](https://github.com/alithmdev/free-pdf/releases/latest)** for Windows, Mac or Linux. No account, no watermark, no page limit. Your files are never uploaded: the app does all the work on your own device.

![Five pages from a PDF and two photos lying on a green cutting mat, ready to be sorted](docs/table.png)

Also in [Spanish](https://alithm.dev/pdf/es/), [Portuguese](https://alithm.dev/pdf/pt/) and [German](https://alithm.dev/pdf/de/).

## What it does

- Opens PDF, JPG, PNG, WebP and iPhone photos (HEIC). A PDF with a password opens too, when you know the password.
- Sorts pages by dragging, or with the keyboard. Turn, copy, remove, undo.
- Writes on a page: text, date, check marks, and a signature you draw or type.
- Saves everything as one PDF, only the pages you chose, each page as its own PDF, or pages as JPG pictures.
- Makes the file smaller when it is too big for an e-mail. Text stays sharp, only photos inside get fewer dots.
- Takes the hidden notes out of your photos, such as the place where they were taken.
- Works without internet after the first visit, and can be installed: in Chrome or Edge use the install button in the address bar, on an iPhone use Share, then Add to Home Screen.

![A page open for signing, with a signature at the bottom](docs/sign.png)

## Good to know

- The installers aren't signed, so Windows and Mac warn you before the first start. [The release page](https://github.com/alithmdev/free-pdf/releases/latest) says what that means and how to check a file.
- The signature is a picture on the page. It is not a digital certificate.
- A PDF with a password is opened on your device, and the password is not stored. The PDF you save has no password and none of the limits of the old one, such as "no copying". The app says so.
- When the owner of a PDF doesn't allow changes or printing, the app doesn't add it. If the app asks for a password, the owner's password lets you in.
- PDFs locked in other ways, such as with a certificate, can't be opened. The app tells you what to do instead.
- Filled-in form fields become part of the page, so they can't get lost. They can't be changed afterwards.
- Files attached inside a PDF aren't copied. The app says so when a PDF has them.
- "Smaller file" changes photos stored as JPEG. Scans stored in other ways stay as they are.

Something wrong or missing? [Tell us](https://github.com/alithmdev/free-pdf/issues). Please don't attach private papers.

## Keyboard

| Keys | What happens |
| --- | --- |
| Arrow keys | Go from page to page |
| Space | Choose a page |
| Alt + arrow keys | Move the chosen pages |
| Enter | Open a page to write on it |
| Delete | Remove the chosen pages |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Ctrl + S | Save the PDF |

## Run it yourself

There is nothing to build. With [Node.js](https://nodejs.org) 22 or newer:

```
git clone https://github.com/alithmdev/free-pdf
cd free-pdf
node serve.mjs
```

Tests: `node --test`. The folder `web` is the whole app and can be put on any web host.

## Built with

[PDF.js](https://github.com/mozilla/pdf.js) shows the pages, [pdf-lib](https://github.com/Hopding/pdf-lib) writes the file, and [libheif](https://github.com/strukturag/libheif) reads iPhone photos. Their licenses are in [THIRD-PARTY.md](THIRD-PARTY.md). Free PDF itself is under the [MIT license](LICENSE).

Free PDF is one of the free apps from [Alithm](https://alithm.dev).
