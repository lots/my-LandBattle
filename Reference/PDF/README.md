# Reference PDFs

Offline PDF reference set compiled for the Luzhanqi project (2026-12-26). These files are study/reference material for the game; for rules specific to this implementation, the executable source (`src/engine/rules.ts` + tests) and the in-app bilingual Field Manual remain authoritative.

## Files

| File | Pages | Source / rights |
|---|---:|---|
| `AncientChess_Luzhanqi_Rules_Booklet.pdf` | 3 | Downloaded unchanged from the publicly accessible AncientChess.com booklet copy at fichier-pdf.fr (© 2007 Rick Knowlton). Page 1 permits free printed/electronic redistribution not for profit, provided the booklet is not changed and copyright/contact text remains intact. The downloaded file is byte-for-byte the original upload. |
| `AncientChess_Luzhanqi_Rules_Booklet_Bilingual_EN_ZH.pdf` | 6 | Project-prepared bilingual (English/Chinese) reference edition of the AncientChess booklet for offline study; original attribution © 2007 Rick Knowlton is retained. This is a translated/annotated derivative, not the unchanged original file — check the original terms before redistributing it. |
| `Two_Player_Luzhanqi_Competition_Rules_CN.pdf` | 2 | Typeset PDF conversion of the external `junqi-2p-competition-rules.docx` (China Computer Game Competition website; original author/open licence not recorded; rights belong to the original publisher). The DOCX itself was removed from this repository in v1.6.1; the PDF is kept as a rules reference. |
| `Two_Player_Luzhanqi_Competition_Rules_Bilingual_EN_ZH.pdf` | 4 | Project-prepared bilingual (English + Chinese) reference edition of the same two-player competition rules. Rights in the original rules remain with their publisher; translation/editorial additions are project-prepared. |
| `Luzhanqi_Reference_Packet_EN_ZH.pdf` | 5 | Original project-prepared editorial packet: published-book bibliography, legal access links, licence notes, rules comparison and sources. It does not reproduce copyrighted book text. |
| `Luzhanqi_Reference_Packet_Bilingual_EN_ZH.pdf` | 10 | Expanded project-prepared bilingual edition of the reference packet (English + Chinese). It does not reproduce copyrighted book text. |

## Published books are not included

No complete PDFs of the commercially published 四国军棋 books were found that were legally free to redistribute. They remain copyrighted; this folder does not contain pirated scans. `Luzhanqi_Reference_Packet_EN_ZH.pdf` / its bilingual edition list the books, ISBNs, catalogue/library records and official WeRead reading pages where available.

## Important variant notes

- The AncientChess English booklet is a short classic introduction. Its landmine rule differs from this project: the booklet says a non-Engineer attacking a mine causes both pieces to be removed; this project follows the competition/Chinese-house convention where the non-Engineer attacker dies and the mine survives.
- The Chinese competition rules use referees, tournament timing and a 31-ply no-contact condition. This app uses its own local rules: optional **Reveal after combat** (default **Do not reveal**), Commander-death flag reveal, a configurable per-side no-combat move limit (default 20 moves, range 5–50; exceeding it loses by passivity; legacy records without the field use the old 100-ply draw), configurable Battle Report detail (default Compact), and so on. Do not apply one reference blindly to the other.
- The app's Modern Rules (军种2), including the 30% defender retreat line, >50% camp exit gate, random battle/health mechanics, and corner badges, are project-specific and are documented in the bilingual in-app manual / READMEs, not in the published four-player books.

## Integrity

`SHA256SUMS.txt` lists checksums for all six PDF files in this folder.

## Main online sources checked

- AncientChess Luzhanqi booklet page: https://www.fichier-pdf.fr/2015/04/22/ancientchess-com-luzhanqi/
- Competition rules DOCX source: http://computergames.caai.cn/download/rules/%e5%86%9b%e6%a3%8b%e9%a1%b9%e7%9b%ae%e8%a7%84%e5%88%99.docx
- Book catalogue/reading links: inside `Luzhanqi_Reference_Packet_EN_ZH.pdf` §5–§6 and `Reference/CREDITS.md`.
