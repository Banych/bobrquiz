const SAMPLE = {
  title: 'New Year party',
  rounds: [
    {
      name: 'Round 1',
      themes: [
        {
          name: 'Beavers',
          cells: [
            {
              price: 100,
              question: 'What do beavers build across rivers?',
              answer: 'Dams',
            },
            {
              price: 200,
              question: 'What is the home of a beaver called?',
              answer: 'A lodge',
              note: 'Accept "a hut" too',
            },
            {
              price: 300,
              type: 'double',
              question: 'How many front teeth does a beaver have?',
              answer: 'Four',
            },
            {
              price: 400,
              type: 'bonus',
              question: 'Show everybody how a beaver swims',
              points: 400,
            },
          ],
        },
      ],
    },
  ],
};

/**
 * What the host gives to Claude to get a pack in the import format. It asks
 * only for what can be played today: anything else would block the game.
 */
export const SVOYAK_PROMPT = `Write questions for a party quiz like "Своя игра" (Jeopardy). The host reads the board on a TV, players press a button and answer aloud, and the host decides whether the answer is right.

Answer with one JSON code block and nothing else, in exactly this format:

${JSON.stringify(SAMPLE, null, 2)}

Rules of the format:
- Use only the fields shown. "note" is optional and only the host sees it: other answers to accept, or a short explanation.
- Every cell needs a price, a question and an answer; only a "bonus" cell may have no answer. "price" is a whole number from 1 to 100000, without quotes.
- "type" makes a cell a surprise that nobody knows of before it is opened. Leave it out for a normal cell. Unless I say otherwise: 2 or 3 cells with a "type" in a round, in different themes and at different prices.
  - "double": a right or a wrong answer counts double.
  - "thief": a right answer takes its points from the leader.
  - "cat": the player who chose the cell gives the question to another player, who alone answers it.
  - "melt": the price falls while nobody presses the button.
  - "swap": a right answer may swap scores with another player instead of taking the price. At most one in the whole pack, and not in the last round.
  - "flip": a right answer may turn any player's score from plus to minus or back instead of taking the price. At most one in the whole pack, and not in the last round.
  - "bonus": nobody answers. "question" is a small funny task or a toast for the player who chose the cell, and "points" is what it brings: a whole number from -100000 to 100000. Only this type has "points".
- A round may also have "noMinus": true, beside its "name": then a wrong answer costs nothing there. Only when I ask for it.
- A round may also have "surprises", beside its "name": how many of its normal cells the game turns into special ones by chance, a whole number that is not above the count of its normal cells. Only when I ask for it.
- At most 20 rounds, 8 themes in a round and 8 cells in a theme. Unless I say otherwise: 2 rounds, 6 themes in each, 5 cells in each theme. Prices are 100 to 500 in round 1 and 200 to 1000 in round 2.
- Names of rounds and themes: at most 80 characters. Questions: at most 200 characters, because they must be readable on a TV. Answers: a few words, at most 200 characters.
- No comments and no commas after the last item. Inside a text, write a quotation mark as \\" and a line break as \\n.

Rules of the questions:
- A higher price means a harder question.
- Every question has one clear answer that can be said aloud in a few words.
- Don't give the answer away in the question or in the theme's name.
- Use only facts you are sure of. Leave out anything that changes from year to year.
- Write names, questions and answers in the language of my wishes below.

My wishes (themes, language, how hard, how many rounds):
`;
