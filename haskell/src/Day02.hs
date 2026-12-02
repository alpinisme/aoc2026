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

-- Ordered so that Red is ranked highest in distance (from an assumed starting point of Red)
data Color = Orange | Yellow | Green | Blue | Violet | Red
  deriving (Eq, Show, Enum, Ord, Bounded, Generic)

instance NFData Color

colorCount :: Int
colorCount = fromEnum (maxBound :: Color) + 1

advance :: Color -> Int -> (Int, Color)
advance color count = (rounds, toEnum next)
  where
    (rounds, next) = (fromEnum color + count) `divMod` colorCount

distance :: Color -> Color -> Int
distance a b = case compare (fromEnum a) (fromEnum b) of
  LT -> fromEnum b - fromEnum a
  GT -> colorCount + fromEnum b - fromEnum a
  EQ -> colorCount

colorChar :: Color -> Char
colorChar color = case color of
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

part1 :: Params -> Input -> Int
part1 _ps input = fst $ foldl next (0, Red) input
  where
    next (acc, currentColor) nextColor = (acc + distance currentColor nextColor, nextColor)

maximizeDistance :: Input -> Input
maximizeDistance input = List.concat . List.group $ List.sortOn Down input

part2 :: Params -> Input -> Int
part2 _ps input = fst $ foldl next (0, Red) (maximizeDistance input)
  where
    next (acc, currentColor) nextColor = (acc + distance currentColor nextColor, nextColor)
