# A stated total is contrasted with the quantity rows of its unit

_Accepted 2026-12-19. Builds on [0051](0051-buyer-quantity-corrections-survive-reconstruction.md)._

The documents of a Licitación can state a total in prose, such as about 4.110 m of channels, while the Partidas add up to 4.124,2 m. KAI read each figure exactly but nobody saw that they disagree.

The Ficha now reads, from the pages of the files its data cites, each sentence that calls a measure a total, with its unit. It compares that total with the sum of the scanned quantity rows of the same unit. Metres and square metres never mix. A unit with an unread row has no reliable sum and is not compared. A sentence that does not say it is a total is ignored, so a single Partida's length is not taken as one.

When the figures differ, Cantidades escaneadas shows a warning with the file, the page and the quoted sentence, both figures, the difference and a clarification question for the mandante. The difference is never spread over the Partidas: no quantity changes until the person corrects a row. The check is computed on each read and stores nothing.
