{-# LANGUAGE ExistentialQuantification #-}

-- | Shared runner for the Advent of Code harness. Each @DayNN@ module exports
-- @solution = Solution parse part1 part2@; the harness talks to the executable
-- over stdin/stdout (see tools/aoc/runner.ts).
--
-- Put helpers shared across days in this module (or new modules next to it).
module Aoc
  ( Solution (..),
    Params,
    param,
    paramStr,
    Answer (..),
    PuzzleInput (..),
    runSolution,
  )
where

import Control.DeepSeq (NFData, force)
import Control.Exception (evaluate)
import Control.Monad (when)
import Data.ByteString qualified as BS
import Data.List (intercalate)
import Data.Map.Strict qualified as M
import Data.Text (Text)
import Data.Text qualified as T
import Data.Text.Encoding qualified as TE
import GHC.Clock (getMonotonicTimeNSec)
import Numeric.Natural (Natural)
import System.Environment (getArgs)
import System.IO

-- | A day's solution. @parse@ may take the raw input as 'String', 'Text' or
-- 'ByteString' (whichever its type signature says); the conversion happens
-- before the parse timer starts. The parsed type must be 'NFData' so parsing
-- can be timed on its own (it's fully evaluated before part 1 starts).
data Solution = forall s i a b. (PuzzleInput s, NFData i, Answer a, Answer b) => Solution (s -> i) (Params -> i -> a) (Params -> i -> b)

-- | Types the raw puzzle input can be handed to @parse@ as.
class (NFData s) => PuzzleInput s where
  fromBytes :: BS.ByteString -> s

instance PuzzleInput BS.ByteString where fromBytes = id
instance PuzzleInput Text where fromBytes = TE.decodeUtf8
instance PuzzleInput [Char] where fromBytes = T.unpack . TE.decodeUtf8

-- | Settings that differ between the examples and the real input,
-- e.g. @param "size" 71 ps@ where an example sets @size=7@.
type Params = M.Map String String

param :: (Read a) => String -> a -> Params -> a
param k def ps = maybe def read (M.lookup k ps)

paramStr :: String -> String -> Params -> String
paramStr k def ps = M.findWithDefault def k ps

-- | Things that can be printed as an answer (without 'show''s quotes for strings).
class Answer a where
  answer :: a -> String

instance Answer Int where answer = show
instance Answer Integer where answer = show
instance Answer Word where answer = show
instance Answer Natural where answer = show
instance Answer Double where answer = show
instance Answer [Char] where answer = id
instance Answer Text where answer = T.unpack

timed :: IO a -> IO (a, Integer)
timed act = do
  t0 <- getMonotonicTimeNSec
  x <- act
  t1 <- getMonotonicTimeNSec
  pure (x, fromIntegral (t1 - t0))

report :: String -> Integer -> Maybe String -> IO ()
report name ns ans =
  putStrLn . intercalate "\t" $ ["aoc", name, show ns] <> maybe [] (pure . concatMap escape) ans
  where
    escape '\n' = "\\n"
    escape c = [c]

runSolution :: Solution -> IO ()
runSolution (Solution parse part1 part2) = do
  hSetBuffering stdout LineBuffering
  args <- getArgs
  let (part, rest) = case args of
        (p : xs) -> (p, xs)
        [] -> ("all", [])
      params = M.fromList [(k, v) | a <- rest, (k, '=' : v) <- [break (== '=') a]]
  input <- BS.getContents >>= evaluate . force . fromBytes
  (parsed, tp) <- timed (evaluate (force (parse input)))
  report "parse" tp Nothing
  when (part `elem` ["1", "all"]) $ do
    (a, t) <- timed (evaluate (force (answer (part1 params parsed))))
    report "part1" t (Just a)
  when (part `elem` ["2", "all"]) $ do
    (b, t) <- timed (evaluate (force (answer (part2 params parsed))))
    report "part2" t (Just b)
