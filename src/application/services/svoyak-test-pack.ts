import type { PackContent } from '@domain/svoyak/pack';

/** A fixed 3 × 3 board for trying the buzzer. */
export const SVOYAK_TEST_PACK: PackContent = {
  title: 'Test board',
  rounds: [
    {
      name: 'Round 1',
      themes: [
        {
          name: 'Бобры',
          cells: [
            {
              price: 100,
              type: 'normal',
              question: 'Что бобры строят на реках?',
              answer: 'Плотины',
            },
            {
              price: 200,
              type: 'normal',
              question: 'Как называется жилище бобра?',
              answer: 'Хатка',
            },
            {
              price: 300,
              type: 'normal',
              question: 'Чем бобр бьёт по воде, предупреждая об опасности?',
              answer: 'Хвостом',
            },
          ],
        },
        {
          name: 'Космос',
          cells: [
            {
              price: 100,
              type: 'normal',
              question: 'Какая планета ближе всех к Солнцу?',
              answer: 'Меркурий',
            },
            {
              price: 200,
              type: 'normal',
              question: 'Кто первым из людей полетел в космос?',
              answer: 'Юрий Гагарин',
            },
            {
              price: 300,
              type: 'normal',
              question: 'Какая планета Солнечной системы самая большая?',
              answer: 'Юпитер',
            },
          ],
        },
        {
          name: 'Новый год',
          cells: [
            {
              price: 100,
              type: 'normal',
              question: 'Как зовут внучку Деда Мороза?',
              answer: 'Снегурочка',
            },
            {
              price: 200,
              type: 'normal',
              question: 'В каком фильме герой по ошибке улетает в Ленинград?',
              answer: '«Ирония судьбы, или С лёгким паром!»',
            },
            {
              price: 300,
              type: 'normal',
              question: 'Какой город считается родиной Деда Мороза в России?',
              answer: 'Великий Устюг',
            },
          ],
        },
      ],
    },
  ],
};
