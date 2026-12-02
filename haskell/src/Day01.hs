-- | Day 1
module Day01 (solution) where

import Aoc
import Data.Map (Map)
import qualified Data.Map as Map
import qualified Data.Map.Strict as StrictMap
import qualified Data.List as List
import Data.Ord (comparing, Down (Down))

type Input = [Int]

solution :: Solution
solution = Solution parse part1 part2

parse :: String -> Input
parse = map read . lines

count :: Input -> Map Int Int
count = List.foldl' (\mp key -> StrictMap.insertWith (+) key 1 mp) Map.empty

part1 :: Params -> Input -> Int
part1 _ps input = product . take 3 . map fst $ List.sortBy (comparing $ Down . snd) (StrictMap.toList (count input))

part2 :: Params -> Input -> Int
part2 _ps input = product . take 3 . map fst $ List.sortBy (comparing snd) (StrictMap.toList (count input))
