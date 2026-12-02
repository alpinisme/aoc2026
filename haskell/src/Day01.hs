-- | Day 1
module Day01 (solution) where

import Aoc
import Data.Attoparsec.Text qualified as A
import Data.IntMap.Strict qualified as IM
import Data.List (sortOn)
import Data.Ord (Down (..))
import Data.Text (Text)

type Input = [Int]

solution :: Solution
solution = Solution parse part1 part2

parse :: Text -> Input
parse = either error id . A.parseOnly input
  where
    input = A.decimal `A.sepBy` A.endOfLine <* A.skipSpace <* A.endOfInput

frequencies :: Input -> [(Int, Int)]
frequencies xs = IM.toList (IM.fromListWith (+) [(x, 1) | x <- xs])

productOf3 :: (Ord k) => ((Int, Int) -> k) -> Input -> Int
productOf3 key = product . take 3 . map fst . sortOn key . frequencies

part1 :: Params -> Input -> Int
part1 _ = productOf3 (Down . snd)

part2 :: Params -> Input -> Int
part2 _ = productOf3 snd
