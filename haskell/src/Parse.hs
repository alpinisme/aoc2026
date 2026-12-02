module Parse (run, lines) where

import Data.Attoparsec.Text (Parser)
import Data.Attoparsec.Text qualified as A
import Data.Text (Text)
import Prelude hiding (lines)

-- | Run a parser over the whole puzzle input. Trailing whitespace (such as the
-- final newline) is allowed; anything else left unconsumed is an error. A
-- failure calls 'error' with attoparsec's message, which has no position, so a
-- bare "endOfInput" usually means the parser stopped early on an unexpected
-- character.
run :: Parser a -> Text -> a
run parser = either error id . A.parseOnly (parser <* A.skipSpace <* A.endOfInput)

lines :: Parser a -> Parser [a]
lines = (`A.sepBy` A.endOfLine)
