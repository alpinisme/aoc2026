module Main (main) where

import Aoc (runSolution)
import Days (days)
import System.Environment (getArgs, withArgs)
import System.Exit (die)
import Text.Read (readMaybe)

-- Usage: aoc-hs <day> <part> [key=value ...] < input
main :: IO ()
main = do
  args <- getArgs
  case args of
    (d : rest) | Just n <- readMaybe d, Just s <- lookup n days -> withArgs rest (runSolution s)
    _ -> die ("usage: aoc-hs <day> <part> [key=value ...]; days available: " <> show (map fst days))
