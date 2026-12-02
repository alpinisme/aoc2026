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
    runSolution,
  )
where

import Control.DeepSeq (NFData, force)
import Control.Exception (evaluate)
import Control.Monad (when)
import Data.List (intercalate)
import Data.Map.Strict qualified as M
import GHC.Clock (getMonotonicTimeNSec)
import Numeric.Natural (Natural)
import System.Environment (getArgs)
import System.IO

-- | A day's solution. The input type must be 'NFData' so parsing can be timed
-- on its own (it's fully evaluated before part 1 starts).
data Solution = forall i a b. (NFData i, Answer a, Answer b) => Solution (String -> i) (Params -> i -> a) (Params -> i -> b)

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
  hSetEncoding stdin utf8
  args <- getArgs
  let (part, rest) = case args of
        (p : xs) -> (p, xs)
        [] -> ("all", [])
      params = M.fromList [(k, v) | a <- rest, (k, '=' : v) <- [break (== '=') a]]
  input <- getContents >>= evaluate . force
  (parsed, tp) <- timed (evaluate (force (parse input)))
  report "parse" tp Nothing
  when (part `elem` ["1", "all"]) $ do
    (a, t) <- timed (evaluate (force (answer (part1 params parsed))))
    report "part1" t (Just a)
  when (part `elem` ["2", "all"]) $ do
    (b, t) <- timed (evaluate (force (answer (part2 params parsed))))
    report "part2" t (Just b)
