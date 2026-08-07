/**
 * The preset course catalogue.
 *
 * Built once as frozen module constants and shared by every school, so no
 * school pays to rebuild fifty questions.
 */

import { makeCourse, type Course } from './domain/course.js';
import { courseCode } from './domain/ids.js';
import { fillInGap, multipleChoice, trueFalse, type Question } from './domain/question.js';

const RUST: readonly Question[] = [
  multipleChoice('Which keyword makes a binding mutable?', ['let', 'mut', 'var', 'const'], 1),
  trueFalse('A value may have two mutable references alive at the same time.', false),
  multipleChoice('Which type owns its heap-allocated text?', ['&str', 'String', 'char', 'str'], 1),
  trueFalse('Rust manages memory with a garbage collector.', false),
  fillInGap('The keyword that attaches methods to a type is ___', 'impl'),
  multipleChoice(
    'Which macro prints a line to standard output?',
    ['print!', 'println!', 'format!', 'write!'],
    1,
  ),
  trueFalse('The Option type has exactly two variants, Some and None.', true),
  fillInGap("The Cargo subcommand that runs a project's tests is `cargo ___`", 'test'),
  multipleChoice(
    'What is the default integer type for an unannotated whole number?',
    ['i32', 'u32', 'i64', 'usize'],
    0,
  ),
  fillInGap('The enum used for recoverable errors, holding Ok and Err, is ___', 'Result'),
];

const SOLIDITY: readonly Question[] = [
  multipleChoice(
    'Which modifier marks a function that reads state but never modifies it?',
    ['pure', 'view', 'payable', 'external'],
    1,
  ),
  trueFalse('Solidity is a statically typed language.', true),
  fillInGap('The smallest denomination of ether is called a ___', 'wei'),
  multipleChoice(
    'Which type holds an Ethereum account identifier?',
    ['bytes32', 'address', 'uint256', 'string'],
    1,
  ),
  trueFalse('A constructor runs once at deployment, not on every call.', true),
  fillInGap('The keyword that defines a custom grouped data type is ___', 'struct'),
  multipleChoice(
    'Which visibility allows calls only from inside the same contract?',
    ['public', 'private', 'external', 'internal'],
    1,
  ),
  trueFalse('A mapping can be iterated over directly in Solidity.', false),
  fillInGap('The statement that reverts a transaction when a condition fails is ___', 'require'),
  multipleChoice(
    'Which global holds the address that called the current function?',
    ['msg.sender', 'tx.origin', 'block.coinbase', 'address(this)'],
    0,
  ),
];

const WEB3: readonly Question[] = [
  multipleChoice(
    'Which field in a block links it to the one before it?',
    ['nonce', 'previous hash', 'merkle root', 'timestamp'],
    1,
  ),
  trueFalse('Anyone can read the ledger of a public blockchain.', true),
  fillInGap(
    'A program that runs on a blockchain is called a smart ___',
    'contract',
    'smart contract',
  ),
  multipleChoice(
    'Which consensus mechanism requires validators to lock up tokens?',
    ['proof of work', 'proof of stake', 'proof of authority', 'proof of burn'],
    1,
  ),
  trueFalse('You should paste your private key into a dApp to connect your wallet.', false),
  fillInGap(
    'A token whose units are each unique rather than interchangeable is an ___',
    'NFT',
    'non-fungible token',
  ),
  multipleChoice(
    'Which of these can be shared publicly to receive funds?',
    ['seed phrase', 'wallet address', 'private key', 'keystore password'],
    1,
  ),
  trueFalse('A confirmed transaction can be edited later by its sender.', false),
  fillInGap('A batch of transactions committed to the chain together is called a ___', 'block'),
  multipleChoice(
    'Which is a Layer 2 scaling approach?',
    ['rollups', 'mining', 'hashing', 'airdrops'],
    0,
  ),
];

const PROMPT: readonly Question[] = [
  multipleChoice(
    'What is it called when a prompt includes worked examples?',
    ['zero-shot', 'few-shot', 'fine-tuning', 'pre-training'],
    1,
  ),
  trueFalse('Asking a model to reason step by step is called chain-of-thought prompting.', true),
  fillInGap('A prompt that supplies no examples at all is called ___-shot', 'zero'),
  multipleChoice(
    "Which part of a prompt sets the model's persona and standing rules?",
    ['system prompt', 'temperature', 'token limit', 'stop sequence'],
    0,
  ),
  trueFalse('Raising the temperature generally makes output more deterministic.', false),
  fillInGap('The unit a language model measures text in is the ___', 'token'),
  multipleChoice(
    'What limits how much text a model can consider at once?',
    ['context window', 'vocabulary', 'batch size', 'learning rate'],
    0,
  ),
  trueFalse('Specifying an output format in the prompt makes parsing the reply easier.', true),
  fillInGap(
    'When a model states something false with confidence, it is called a ___',
    'hallucination',
  ),
  multipleChoice(
    'Which setting change makes output more reproducible?',
    ['higher temperature', 'lower temperature', 'a longer prompt', 'more examples'],
    1,
  ),
];

const WEB2: readonly Question[] = [
  multipleChoice(
    'Which HTTP method conventionally creates a new resource?',
    ['GET', 'POST', 'HEAD', 'OPTIONS'],
    1,
  ),
  trueFalse('HTTP 404 means the server refuses to authorise the request.', false),
  fillInGap('The scheme that carries HTTP over an encrypted connection is ___', 'https'),
  multipleChoice('Which status code family indicates a client error?', ['2xx', '3xx', '4xx', '5xx'], 2),
  trueFalse('Cookies are stored by the browser and sent back on later requests.', true),
  fillInGap('The API style built around resources and HTTP verbs is called ___', 'REST', 'RESTful'),
  multipleChoice(
    'What does DNS resolve a domain name into?',
    ['an IP address', 'a MAC address', 'a port number', 'a certificate'],
    0,
  ),
  trueFalse('JSON is a language-independent data interchange format.', true),
  fillInGap(
    'The part of a URL after the question mark is called the query ___',
    'string',
    'parameters',
  ),
  multipleChoice(
    'Which browser storage is discarded when the tab is closed?',
    ['sessionStorage', 'localStorage', 'IndexedDB', 'cookies'],
    0,
  ),
];

const CATALOGUE = [
  { code: 'RUST', title: 'Rust Programming', questions: RUST },
  { code: 'SOLIDITY', title: 'Solidity & Smart Contracts', questions: SOLIDITY },
  { code: 'WEB3', title: 'Web3 Fundamentals', questions: WEB3 },
  { code: 'PROMPT', title: 'Prompt Engineering', questions: PROMPT },
  { code: 'WEB2', title: 'Web2 Foundations', questions: WEB2 },
] as const;

/** The five courses every new school starts with. */
export const catalogue = (): Course[] =>
  CATALOGUE.map((entry) => makeCourse(courseCode(entry.code), entry.title, entry.questions));
