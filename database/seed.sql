SET NAMES utf8mb4;
SET time_zone = '+00:00';

INSERT INTO board_spaces (space_no, space_type) VALUES
  (1, 'normal'),
  (2, 'normal'),
  (3, 'normal'),
  (4, 'boost'),
  (5, 'normal'),
  (6, 'normal'),
  (7, 'bug'),
  (8, 'normal'),
  (9, 'boost'),
  (10, 'normal'),
  (11, 'normal'),
  (12, 'bug'),
  (13, 'normal'),
  (14, 'normal'),
  (15, 'boost'),
  (16, 'normal'),
  (17, 'normal'),
  (18, 'bug'),
  (19, 'normal'),
  (20, 'boost'),
  (21, 'normal'),
  (22, 'normal'),
  (23, 'bug'),
  (24, 'normal'),
  (25, 'normal'),
  (26, 'boost'),
  (27, 'normal'),
  (28, 'bug'),
  (29, 'normal'),
  (30, 'normal');

SET @creator_id = (SELECT MIN(user_id) FROM users WHERE role = 'admin');

INSERT INTO question_sets (name, level, teacher_id) VALUES ('Default', 'medium', NULL);
SET @set_id = LAST_INSERT_ID();

INSERT INTO questions
  (set_id, card_no, question_text, code_snippet, option_a, option_b, option_c, option_d, correct_option, explanation, created_by)
VALUES
  (@set_id, 1, 'What does this code print?', 'x = 7\nif x > 5:\n    print("big")\nelse:\n    print("small")', 'small', 'big', 'Nothing is printed', 'big small', 'B', '7 > 5 is True, so the if block runs and the else block is skipped.', @creator_id),
  (@set_id, 2, 'What does this code print?', 'score = 65\nif score >= 80:\n    print("Gold")\nelif score >= 60:\n    print("Silver")\nelse:\n    print("Bronze")', 'Gold', 'Silver', 'Silver Bronze', 'Bronze', 'B', '65 >= 80 is False, so Python checks the elif: 65 >= 60 is True, so it prints Silver and skips the rest of the chain.', @creator_id),
  (@set_id, 3, 'What does this code print?', 'a = 3\nb = "3"\nif a == b:\n    print("same")\nelse:\n    print("different")', 'different', 'Error', 'same', 'Nothing is printed', 'A', 'a is the integer 3 and b is the string "3". Values of different types are not equal, so == gives False and the else branch runs.', @creator_id),
  (@set_id, 4, 'What does this code print?', 'age = 15\nhas_ticket = True\nif age >= 13 and has_ticket:\n    print("Enter")\nelse:\n    print("Wait")', 'Enter', 'Wait', 'Enter Wait', 'Error', 'A', 'and needs both sides to be True. age >= 13 is True and has_ticket is True, so the if branch runs.', @creator_id),
  (@set_id, 5, 'What does this code print?', 'raining = False\ncold = False\nif raining or not cold:\n    print("Stay in")\nelse:\n    print("Go out")', 'Nothing is printed', 'Stay in Go out', 'Go out', 'Stay in', 'D', 'raining is False, but not cold is True. or needs only one True side, so the condition is True and Stay in is printed.', @creator_id),
  (@set_id, 6, 'What does this code print?', 'n = 12\nif n % 2 == 0:\n    if n > 10:\n        print("even, big")\n    else:\n        print("even, small")\nelse:\n    print("odd")', 'even, big', 'even, small', 'even, big odd', 'odd', 'A', '12 % 2 is 0, so the outer if runs. Inside it, 12 > 10 is True, so the nested if prints even, big.', @creator_id),
  (@set_id, 7, 'Which word is printed?', 'temp = 30\nif temp > 35:\n    print("hot")\nelif temp > 25:\n    print("warm")\nelif temp > 15:\n    print("mild")\nelse:\n    print("cold")', 'warm mild', 'mild', 'warm', 'hot', 'C', 'Python runs only the first branch whose condition is True. temp > 25 is the first True one, so later branches are skipped even though temp > 15 is also True.', @creator_id),
  (@set_id, 8, 'What does this code print?', 'x = 10\nif x > 5:\n    print("A", end=" ")\nif x > 8:\n    print("B", end=" ")\nelse:\n    print("C", end=" ")', 'B', 'A C', 'A', 'A B', 'D', 'These are two separate if statements, so both are checked. 10 > 5 prints A, then 10 > 8 prints B.', @creator_id),
  (@set_id, 9, 'What does this code print?', 'name = ""\nif name:\n    print("Hello", name)\nelse:\n    print("No name")', 'Hello', 'Error', 'Hello No name', 'No name', 'D', 'An empty string counts as False in a condition, so the else branch runs.', @creator_id),
  (@set_id, 10, 'What does this code print?', 'x = 5\nif 1 < x < 10:\n    print("in range")\nelse:\n    print("out of range")', 'in range', 'Nothing is printed', 'out of range', 'Error', 'A', 'Python allows chained comparisons. 1 < x < 10 means 1 < x and x < 10, and both are True for 5.', @creator_id),
  (@set_id, 11, 'What does this code print?', 'for i in range(4):\n    print(i, end=" ")', '1 2 3 4', '0 1 2 3', '1 2 3', '0 1 2 3 4', 'B', 'range(4) starts at 0 and stops before 4, giving 0, 1, 2, 3.', @creator_id),
  (@set_id, 12, 'What does this code print?', 'for i in range(2, 10, 3):\n    print(i, end=" ")', '2 5 8', '2 4 6 8', '3 6 9', '2 5 8 11', 'A', 'range(2, 10, 3) starts at 2 and adds 3 each time: 2, 5, 8. The next value, 11, is not below 10, so the loop stops.', @creator_id),
  (@set_id, 13, 'How many times is Hi printed?', 'for i in range(1, 6):\n    print("Hi")', '4', '5', '6', '1', 'B', 'range(1, 6) gives 1, 2, 3, 4, 5: five values, so the loop body runs five times.', @creator_id),
  (@set_id, 14, 'What does this code print?', 'total = 0\nfor n in [3, 5, 2]:\n    total += n\nprint(total)', '10', '2', '0', '352', 'A', 'The loop adds each item to total: 0 + 3 + 5 + 2 = 10. print runs once, after the loop.', @creator_id),
  (@set_id, 15, 'What does this code print?', 'count = 0\nfor n in range(1, 11):\n    if n % 3 == 0:\n        count += 1\nprint(count)', '4', '1', '10', '3', 'D', 'Between 1 and 10, only 3, 6 and 9 divide evenly by 3, so count goes up three times.', @creator_id),
  (@set_id, 16, 'What does this code print?', 'n = 1\nwhile n < 20:\n    n = n * 2\nprint(n)', '20', '32', '16', '64', 'B', 'n doubles: 2, 4, 8, 16, 32. When n is 16 the condition is still True, so it doubles to 32. Then 32 < 20 is False and the loop stops.', @creator_id),
  (@set_id, 17, 'What does this code print?', 'x = 10\ncount = 0\nwhile x > 0:\n    x -= 3\n    count += 1\nprint(count)', '10', '4', '3', '5', 'B', 'x goes 10 -> 7 -> 4 -> 1 -> -2. The body runs four times before x > 0 becomes False.', @creator_id),
  (@set_id, 18, 'What does this code print?', 'for ch in "code":\n    print(ch.upper(), end="")', 'code', 'C', 'C O D E', 'CODE', 'D', 'A for loop over a string visits each character. end="" prints them with no space between, giving CODE.', @creator_id),
  (@set_id, 19, 'What does this code print?', 'for i in range(5, 0, -2):\n    print(i, end=" ")', '5 4 3 2 1', '5 3 1 -1', '5 3 1', '1 3 5', 'C', 'A negative step counts down: 5, 3, 1. The next value, -1, is not above the stop value 0, so the loop ends.', @creator_id),
  (@set_id, 20, 'What does this code print?', 'count = 0\nfor i in range(3):\n    for j in range(2):\n        count += 1\nprint(count)', '5', '6', '3', '2', 'B', 'The inner loop runs 2 times for each of the 3 outer passes: 3 x 2 = 6.', @creator_id),
  (@set_id, 21, 'What does this code print?', 'for i in range(10):\n    if i == 4:\n        break\n    print(i, end=" ")', '0 1 2 3 5 6 7 8 9', '0 1 2 3 4', '0 1 2 3', '4', 'C', 'break stops the whole loop as soon as i is 4, before 4 is printed.', @creator_id),
  (@set_id, 22, 'What does this code print?', 'for i in range(6):\n    if i % 2 == 0:\n        continue\n    print(i, end=" ")', '1 3', '0 2 4', '1 3 5', '0 1 2 3 4 5', 'C', 'continue skips the rest of the body for even numbers, so only the odd numbers 1, 3 and 5 are printed.', @creator_id),
  (@set_id, 23, 'What does this code print?', 'n = 0\nwhile True:\n    n += 5\n    if n > 12:\n        break\nprint(n)', 'Nothing - it loops forever', '10', '15', '12', 'C', 'n goes 5, 10, 15. When n is 15, n > 12 is True, so break ends the loop and 15 is printed.', @creator_id),
  (@set_id, 24, 'What does this code print?', 'count = 0\nfor i in range(3):\n    for j in range(5):\n        if j == 2:\n            break\n        count += 1\nprint(count)', '6', '2', '15', '3', 'A', 'break only leaves the inner loop. Each outer pass counts j = 0 and 1, then breaks, so 3 x 2 = 6.', @creator_id),
  (@set_id, 25, 'What does this code print?', 'i = 0\ntotal = 0\nwhile i < 5:\n    i += 1\n    if i == 3:\n        continue\n    total += i\nprint(total)', '15', '10', '9', '12', 'D', 'i takes the values 1 to 5, but continue skips adding 3. So total = 1 + 2 + 4 + 5 = 12.', @creator_id),
  (@set_id, 26, 'Which line, added inside the loop, stops this loop from running forever?', 'x = 0\nwhile x < 5:\n    print(x)\n    # missing line', 'x = x - 1', 'x = 0', 'x = x + 1', 'print(x + 1)', 'C', 'The condition x < 5 only becomes False if x grows. x = x + 1 increases x each pass, so the loop ends after printing 0 to 4.', @creator_id),
  (@set_id, 27, 'What does this code print?', 'words = ["cat", "elephant", "dog", "giraffe"]\nfor w in words:\n    if len(w) > 3 and w[0] != "e":\n        print(w, end=" ")', 'elephant giraffe', 'cat dog', 'elephant', 'giraffe', 'D', 'Both conditions must be True. elephant is long but starts with e; cat and dog are too short. Only giraffe passes.', @creator_id),
  (@set_id, 28, 'What does this code print?', 'for i in range(3):\n    pass\nprint(i)', '3', '0', '2', 'Error', 'C', 'The loop variable keeps its last value after the loop ends. range(3) ends at 2, so 2 is printed.', @creator_id),
  (@set_id, 29, 'What does this code print?', 'n = 10\nwhile n < 5:\n    print("looping")\n    n += 1\nprint("done")', 'looping done', 'done', 'Nothing is printed', 'looping', 'B', 'The while condition is checked before the first pass. 10 < 5 is False, so the body never runs and only done is printed.', @creator_id),
  (@set_id, 30, 'What does this code print?', 'for n in range(1, 7):\n    if n % 2 == 0 and n % 3 == 0:\n        print("Both", end=" ")\n    elif n % 3 == 0:\n        print("Three", end=" ")\n    elif n % 2 == 0:\n        print("Two", end=" ")\n    else:\n        print(n, end=" ")', '1 Two Three Two 5 Both', '1 Two Three Two 5 Three', '1 2 3 4 5 6', '1 Two Three Two 5 Two', 'A', '6 divides by both 2 and 3, and the Both test comes first, so it wins. The order of the if/elif branches decides the result.', @creator_id);
