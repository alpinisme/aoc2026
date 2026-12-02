-- | Day 2
module Day02 (solution) where

import Aoc
import Control.DeepSeq (NFData)
import Data.Attoparsec.Text (Parser)
import Data.Attoparsec.Text qualified as A
import Data.List qualified as List
import Data.Ord (Down (Down))
import Data.Text (Text)
import GHC.Generics (Generic)

type Input = [Color]

solution :: Solution
solution = Solution parse part1 part2

data Color = Red | Orange | Yellow | Green | Blue | Violet
  deriving (Eq, Show, Enum, Ord, Bounded, Generic)

instance NFData Color

colorChar :: Color -> Char
colorChar = \case
  Red -> 'r'
  Orange -> 'o'
  Yellow -> 'y'
  Green -> 'g'
  Blue -> 'b'
  Violet -> 'v'

colorParser :: Parser Color
colorParser = A.choice $ map toParser [minBound .. maxBound]
  where
    toParser color = color <$ A.char (colorChar color)

parse :: Text -> Input
parse = either error id . A.parseOnly input
  where
    input = A.many' colorParser <* A.skipSpace <* A.endOfInput

start :: Color
start = Red

colorCount :: Int
colorCount = fromEnum (maxBound :: Color) + 1

distance :: Color -> Color -> Int
distance a b = if a == b then colorCount else (fromEnum b - fromEnum a) `mod` colorCount

totalDistance :: Input -> Int
totalDistance input = sum $ zipWith distance (start : input) input

part1 :: Params -> Input -> Int
part1 _ps = totalDistance

part2 :: Params -> Input -> Int
part2 _ps = totalDistance . List.sortOn (Down . distance start)
