module Parse (run, lines) where

import Control.Applicative ((<|>))
import Data.Attoparsec.Text (Parser)
import Data.Attoparsec.Text qualified as A
import Data.List qualified as List
import Data.Text (Text)
import Data.Text qualified as T
import Prelude hiding (lines)

-- | Run a parser over the whole puzzle input. Trailing whitespace (such as the
-- final newline) is allowed; anything else left unconsumed is an error.
run :: Parser a -> Text -> a
run parser text = case A.feed (A.parse exhaustive text) T.empty of
  A.Done _rest a -> a
  A.Fail rest ctxs msg -> errorWithoutStackTrace (showCtxs ctxs <> msg <> location rest <> show (T.take 10 rest))
  A.Partial _ -> error "Unexpected: can't happen after feeding empty, but must be handled"
  where
    exhaustive = parser <* ((A.skipSpace *> A.endOfInput) <|> fail "unexpected input")
    showCtxs ctxs = List.intercalate ", " ctxs <> if List.null ctxs then "" else ": "
    location rest = " at line " <> show line <> ", column " <> show column <> ": "
      where
        consumed = T.dropEnd (T.length rest) text
        line = 1 + T.count (T.singleton '\n') consumed
        column = 1 + T.length (T.takeWhileEnd (/= '\n') consumed)

lines :: Parser a -> Parser [a]
lines = (`A.sepBy` A.endOfLine)
