"""Editorial seed content: authors, topics and long-form stories.

All HTML here goes through `sanitize_html` before it is stored, so it only uses tags the
sanitizer allows. Cover/avatar URLs are Unsplash photos (verified to resolve).
"""

from __future__ import annotations

from typing import Any

from app.models import PostStatus, Role


def unsplash(photo_id: str, w: int = 1600) -> str:
    return f"https://images.unsplash.com/photo-{photo_id}?w={w}&q=80&auto=format&fit=crop"


def avatar(photo_id: str) -> str:
    return f"https://images.unsplash.com/photo-{photo_id}?w=256&h=256&q=80&auto=format&fit=crop&crop=faces"


# email, display name, role, bio, avatar
AUTHORS: list[dict[str, Any]] = [
    {
        "email": "admin@example.com",
        "name": "Maya Chen",
        "role": Role.ADMIN,
        "bio": "Editor-in-chief. Former staff engineer who still reviews every architecture post for clarity first.",
        "avatar": avatar("1494790108377-be9c29b29330"),
    },
    {
        "email": "editor@example.com",
        "name": "Daniel Okafor",
        "role": Role.EDITOR,
        "bio": "Staff platform engineer. Writes about distributed systems, reliability and the people who carry the pager.",
        "avatar": avatar("1507003211169-0a1dd7228f2d"),
    },
    {
        "email": "author@example.com",
        "name": "Sofia Reyes",
        "role": Role.AUTHOR,
        "bio": "Frontend architect and product-minded designer. Thinks a design system is a promise you keep to your team.",
        "avatar": avatar("1573164713714-d95e436ab8d6"),
    },
    {
        "email": "lukas@example.com",
        "name": "Lukas Weber",
        "role": Role.AUTHOR,
        "bio": "ML engineer turned product builder. Ships LLM features, measures them honestly, and deletes the ones that don't work.",
        "avatar": avatar("1500648767791-00dcc994a43e"),
    },
]

TAGS = [
    ("Frontend Architecture", "frontend-architecture"),
    ("System Design", "system-design"),
    ("AI Engineering", "ai-engineering"),
    ("Product Craft", "product-craft"),
    ("Developer Workflows", "developer-workflows"),
]

# Slugs and tags from the original prototype seed; removed so the site only shows the new content.
LEGACY_POST_SLUGS = [
    "hello-world",
    "fastapi-async-sqlalchemy-on-neon",
    "on-demand-revalidation-with-nextjs",
    "draft-ideas",
]
LEGACY_TAG_SLUGS = ["engineering", "python", "nextjs", "announcements"]

POSTS: list[dict[str, Any]] = [
    {
        "slug": "the-component-boundary-problem",
        "title": "The component boundary problem: how to structure a large React codebase",
        "author": "author@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["frontend-architecture"],
        "days_ago": 2,
        "cover": unsplash("1498050108023-c5249f4df085"),
        "excerpt": "Folders by type stop scaling around 200 components. Here is the boundary model we moved to, why it works, and the three lint rules that keep it honest.",
        "seo_description": "A practical model for structuring large React and TypeScript codebases: feature boundaries, public APIs and the lint rules that enforce them.",
        "content": """
<p>Every large frontend codebase eventually develops a gravity well. It is usually a folder called <code>components/</code> that started as a tidy shelf of buttons and quietly became a junk drawer of four hundred files, half of which import each other in circles.</p>
<p>The problem is rarely the components themselves. It is that nothing tells you <em>where one piece of the product ends and the next begins</em>. This post describes the boundary model our team moved to after a painful year, and the small set of rules that keep it from decaying.</p>
<h2>Why folders-by-type stop scaling</h2>
<p>Grouping by technical type (<code>components</code>, <code>hooks</code>, <code>utils</code>) feels organised on day one. By month twelve it has three predictable failure modes:</p>
<ul>
<li><strong>Change is scattered.</strong> Adding one field to a checkout form touches a component, a hook, a type, a test and a fixture in five directories.</li>
<li><strong>Ownership is invisible.</strong> Nobody owns <code>utils/</code>, so everybody edits it and nobody refactors it.</li>
<li><strong>Dependencies point everywhere.</strong> A shared "Button" ends up importing a billing hook because someone needed a quick shortcut.</li>
</ul>
<blockquote><p><strong>The test we use:</strong> if deleting a feature does not mostly mean deleting one folder, the boundaries are in the wrong place.</p></blockquote>
<h2>The boundary model</h2>
<p>We split the codebase into three layers and allow imports in one direction only: downwards.</p>
<table>
<thead><tr><th>Layer</th><th>Contains</th><th>May import from</th></tr></thead>
<tbody>
<tr><td><strong>app</strong></td><td>Routes, page composition, providers</td><td>features, shared</td></tr>
<tr><td><strong>features</strong></td><td>One folder per product capability (checkout, search, billing)</td><td>shared only</td></tr>
<tr><td><strong>shared</strong></td><td>Design system, API client, generic utilities</td><td>nothing internal</td></tr>
</tbody>
</table>
<p>Two features never import each other. If checkout needs to show a search result, the <em>app</em> layer composes them, or the data flows through a shared contract.</p>
<h3>Give every feature a public surface</h3>
<p>Each feature exposes exactly one entry point. Everything else is private by convention and by lint rule.</p>
<pre><code class="language-typescript">// features/checkout/index.ts
export { CheckoutForm } from "./ui/checkout-form";
export { useCartTotals } from "./model/use-cart-totals";
export type { CartLine } from "./model/types";

// Not exported: ./ui/address-fields, ./api/create-order, ./model/reducer
</code></pre>
<h3>Enforce it, or it will not last</h3>
<p>Conventions without enforcement are suggestions. We use three rules, all expressible with <code>eslint-plugin-boundaries</code> or a short custom rule:</p>
<ol>
<li>A feature may only import another module through its <code>index.ts</code>.</li>
<li>A feature may not import from another feature.</li>
<li><code>shared</code> may not import from <code>features</code> or <code>app</code>.</li>
</ol>
<h2>What we got wrong first</h2>
<p>Our first attempt put <em>everything</em> in features, including the design system. Teams then copied the same modal into four features because importing across them was forbidden. The fix was a firmer definition of <code>shared</code>: it holds things with <strong>no product knowledge</strong>. The moment a component mentions an "order" or a "plan", it belongs in a feature.</p>
<h2>Rolling it out without a rewrite</h2>
<p>You do not need a big-bang migration. Start with the rule, not the folders:</p>
<ul>
<li>Add the lint rules as warnings and record the baseline count.</li>
<li>Move one feature at a time, starting with the one that changes most often.</li>
<li>Ratchet the baseline in CI so the number can only go down.</li>
</ul>
<p>After two quarters our median pull request touched 1.4 folders instead of 4.1, and new engineers could find the code for a feature without asking. That, more than any diagram, is the signal that the boundaries are real.</p>
""",
    },
    {
        "slug": "server-components-changed-where-state-lives",
        "title": "Server Components changed where state lives",
        "author": "lukas@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["frontend-architecture"],
        "days_ago": 6,
        "cover": unsplash("1461749280684-dccba630e2f6"),
        "excerpt": "The useful mental model is not 'server versus client'. It is a question of where each piece of state is allowed to change, and who has to wait for it.",
        "seo_description": "A mental model for React Server Components: classify state by who can change it, then place data fetching and interactivity accordingly.",
        "content": """
<p>When Server Components arrived, most of the conversation framed them as a performance feature: ship less JavaScript, render closer to the data. That is true, and it misses the more interesting change. Server Components move the question we ask when we design a screen from <em>"which component renders this?"</em> to <em>"where is this state allowed to change?"</em></p>
<h2>Sort your state by who can change it</h2>
<p>Almost every piece of UI state fits one of four buckets. Naming the bucket first makes the placement decision almost mechanical.</p>
<table>
<thead><tr><th>Kind of state</th><th>Changes when…</th><th>Lives in</th></tr></thead>
<tbody>
<tr><td>Server data</td><td>Someone mutates it, anywhere</td><td>Server Component or cache</td></tr>
<tr><td>URL state</td><td>The user navigates or filters</td><td>Search params</td></tr>
<tr><td>Interaction state</td><td>The user types, hovers or drags</td><td>Client component</td></tr>
<tr><td>Derived state</td><td>Its inputs change</td><td>Computed, never stored</td></tr>
</tbody>
</table>
<blockquote><p>If you are copying server data into <code>useState</code>, you have usually picked the wrong bucket.</p></blockquote>
<h2>A concrete example: a filterable list</h2>
<p>Here is a product list with a search box. The filter is URL state, so the server can render the matching rows and the page is shareable and cacheable for free.</p>
<pre><code class="language-typescript">// app/products/page.tsx (Server Component)
import { SearchBox } from "./search-box";
import { getProducts } from "@/lib/products";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise&lt;{ q?: string }&gt;;
}) {
  const { q } = await searchParams;
  const products = await getProducts({ query: q });

  return (
    &lt;main&gt;
      &lt;SearchBox defaultValue={q} /&gt;
      &lt;ProductGrid products={products} /&gt;
    &lt;/main&gt;
  );
}
</code></pre>
<p>Only the input is interactive, so only the input ships to the browser:</p>
<pre><code class="language-typescript">// app/products/search-box.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";

export function SearchBox({ defaultValue = "" }: { defaultValue?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(defaultValue);
  const query = useDeferredValue(value);

  useEffect(() => {
    const next = new URLSearchParams(params);
    query ? next.set("q", query) : next.delete("q");
    router.replace(`?${next}`, { scroll: false });
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  return &lt;input value={value} onChange={(e) =&gt; setValue(e.target.value)} placeholder="Search products…" /&gt;;
}
</code></pre>
<h2>Pitfalls we keep seeing</h2>
<h3>Passing the world through props</h3>
<p>Because client components cannot import server ones, teams start threading large objects through props. Pass <strong>ids and small serialisable values</strong>, and let the client fetch only what is interactive.</p>
<h3>Waterfalls hidden in the tree</h3>
<p>Each <code>await</code> in a nested server component is a potential serial request. Start independent fetches together and stream the slow parts behind <code>Suspense</code>.</p>
<ul>
<li>Fetch in parallel with <code>Promise.all</code> when the data is independent.</li>
<li>Wrap slow sections in <code>Suspense</code> so the shell paints immediately.</li>
<li>Cache by data, not by component, so the same query is shared.</li>
</ul>
<h2>The takeaway</h2>
<p>Stop asking which side of the network a component belongs to. Ask who can change the state it shows. The answer tells you where it should live, how long it can be cached, and whether it needs to be interactive at all.</p>
""",
    },
    {
        "slug": "designing-for-failure-idempotent-apis",
        "title": "Designing for failure: a practical guide to idempotent APIs",
        "author": "editor@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["system-design"],
        "days_ago": 10,
        "cover": unsplash("1558494949-ef010cbdcc31"),
        "excerpt": "Networks drop responses, clients retry, and suddenly a customer is charged twice. Idempotency keys are the cheapest reliability feature you can add. Here is how to do them properly.",
        "seo_description": "How to design idempotent HTTP APIs with idempotency keys, including a PostgreSQL implementation in Python and the edge cases that bite in production.",
        "content": """
<p>The most expensive bug in any payments system is not a crash. It is a successful request whose <em>response</em> never arrived. The client times out, retries, and the server dutifully does the work twice.</p>
<p>You cannot prevent the network from losing responses. You can only make retries safe. That property is called <strong>idempotency</strong>, and it is the single most valuable reliability feature you can add to a write endpoint.</p>
<h2>What idempotent actually means</h2>
<p>An operation is idempotent if performing it many times has the same effect as performing it once. <code>PUT</code> and <code>DELETE</code> are idempotent by definition. <code>POST</code> is not, so we have to build the guarantee ourselves.</p>
<h2>The idempotency key pattern</h2>
<p>The client generates a unique key per <em>logical</em> operation and sends it in a header. The server stores the outcome the first time and replays it for every later request with the same key.</p>
<ol>
<li>Client sends <code>POST /payments</code> with <code>Idempotency-Key: 7f3c…</code>.</li>
<li>Server atomically records the key as <em>in progress</em>.</li>
<li>Server performs the work and stores the response against the key.</li>
<li>Any retry with the same key receives the stored response, byte for byte.</li>
</ol>
<h3>A PostgreSQL implementation</h3>
<p>The atomic step is the part people get wrong. A unique constraint makes the database the arbiter, so two concurrent retries cannot both win.</p>
<pre><code class="language-python">async def create_payment(db: AsyncSession, key: str, request: PaymentIn) -&gt; PaymentOut:
    fingerprint = hashlib.sha256(request.model_dump_json().encode()).hexdigest()

    claim = await db.execute(
        insert(IdempotencyKey)
        .values(key=key, fingerprint=fingerprint, status="in_progress")
        .on_conflict_do_nothing(index_elements=["key"])
        .returning(IdempotencyKey.key)
    )
    if claim.first() is None:
        existing = await db.scalar(select(IdempotencyKey).where(IdempotencyKey.key == key))
        if existing.fingerprint != fingerprint:
            raise Conflict("Idempotency key reused with a different request")
        if existing.status == "in_progress":
            raise Conflict("A request with this key is still being processed", retry_after=2)
        return PaymentOut.model_validate(existing.response)

    payment = await charge_card(request)
    await db.execute(
        update(IdempotencyKey)
        .where(IdempotencyKey.key == key)
        .values(status="done", response=payment.model_dump(mode="json"))
    )
    await db.commit()
    return payment
</code></pre>
<h2>Edge cases that bite in production</h2>
<table>
<thead><tr><th>Situation</th><th>Wrong behaviour</th><th>Right behaviour</th></tr></thead>
<tbody>
<tr><td>Same key, different body</td><td>Silently replay the old response</td><td>Reject with <code>409</code> or <code>422</code></td></tr>
<tr><td>Retry while the first call is running</td><td>Run the work a second time</td><td>Return <code>409</code> with <code>Retry-After</code></td></tr>
<tr><td>First call failed with a server error</td><td>Cache the failure forever</td><td>Release the key so a retry can succeed</td></tr>
<tr><td>Keys accumulate</td><td>Table grows without bound</td><td>Expire after 24 to 48 hours</td></tr>
</tbody>
</table>
<blockquote><p><strong>Rule of thumb:</strong> store the response, not just the fact that you saw the key. A retry should be indistinguishable from the original success.</p></blockquote>
<h2>Do not forget the downstream calls</h2>
<p>Your endpoint is only as idempotent as the slowest thing it calls. When you charge a card, pass <em>your</em> key through to the payment provider so a retry after a crash between "charge" and "save" cannot double charge.</p>
<p>Idempotency is boring to build and invisible when it works. That is exactly why it is worth building before the incident rather than after.</p>
""",
    },
    {
        "slug": "queues-backpressure-and-saying-no",
        "title": "Queues, backpressure and the art of saying no",
        "author": "admin@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["system-design"],
        "days_ago": 15,
        "cover": unsplash("1451187580459-43490279c0fa"),
        "excerpt": "An unbounded queue is not resilience, it is a delayed outage. Why healthy systems push back, and how to design the 'no' on purpose.",
        "seo_description": "Why unbounded queues fail, how backpressure and load shedding keep systems healthy, and a bounded worker pool in Python.",
        "content": """
<p>A queue feels like safety. Traffic spikes, the queue absorbs it, workers catch up later. Everyone relaxes. Then the spike lasts longer than the queue can drain, latency climbs to minutes, and the system is technically up while being useless to every user.</p>
<h2>An unbounded queue hides the problem</h2>
<p>If arrivals exceed service rate for long enough, an unbounded queue grows until memory runs out. Before that happens, something worse does: <strong>latency</strong>. Little's Law makes the relationship uncomfortably clear.</p>
<blockquote><p><strong>Little's Law:</strong> the average number of items in a system equals arrival rate times the average time each item spends there. Grow the queue and you grow the wait.</p></blockquote>
<p>A user who waits ninety seconds for a response has already retried twice, which adds more load. The queue did not absorb the spike. It amplified it.</p>
<h2>Three ways to push back</h2>
<h3>1. Bound the queue</h3>
<p>Decide the maximum acceptable wait, divide by service time, and that is your queue length. Anything beyond it is rejected immediately, which is kinder than a slow failure.</p>
<h3>2. Shed load by priority</h3>
<p>Not all work is equal. Drop the cheap-to-lose work first, such as analytics pings and prefetches, and protect checkout.</p>
<h3>3. Signal backpressure upstream</h3>
<p>Tell callers to slow down: <code>429</code> with <code>Retry-After</code>, a smaller credit window, or a paused consumer. The goal is for the pressure to propagate to the edge instead of piling up in the middle.</p>
<h2>A bounded worker pool</h2>
<p>This is the smallest useful version in Python. The queue has a hard limit, and a full queue raises immediately instead of waiting.</p>
<pre><code class="language-python">import asyncio

class Overloaded(Exception):
    # Raised when the queue is full; map this to HTTP 429.
    pass

class BoundedPool:
    def __init__(self, workers: int, max_queue: int) -&gt; None:
        self._queue: asyncio.Queue[tuple[Callable, asyncio.Future]] = asyncio.Queue(max_queue)
        self._tasks = [asyncio.create_task(self._worker()) for _ in range(workers)]

    async def submit(self, fn: Callable[[], Awaitable[T]]) -&gt; T:
        future: asyncio.Future[T] = asyncio.get_running_loop().create_future()
        try:
            self._queue.put_nowait((fn, future))
        except asyncio.QueueFull:
            raise Overloaded from None
        return await future

    async def _worker(self) -&gt; None:
        while True:
            fn, future = await self._queue.get()
            try:
                future.set_result(await fn())
            except Exception as exc:
                future.set_exception(exc)
            finally:
                self._queue.task_done()
</code></pre>
<h2>Choosing a strategy</h2>
<table>
<thead><tr><th>Strategy</th><th>Best for</th><th>Trade-off</th></tr></thead>
<tbody>
<tr><td>Bounded queue</td><td>Predictable latency targets</td><td>Rejects some valid work</td></tr>
<tr><td>Priority shedding</td><td>Mixed critical and optional traffic</td><td>Needs honest priorities</td></tr>
<tr><td>Token bucket at the edge</td><td>Protecting shared dependencies</td><td>Requires tuning per client</td></tr>
</tbody>
</table>
<h2>Make the "no" friendly</h2>
<p>A rejection is only useful if clients handle it well. Return a clear status, include <code>Retry-After</code>, and make sure your own retries use exponential backoff with jitter. Otherwise your clients will turn politeness into a thundering herd.</p>
<p>Saying no early is a feature. The systems that stay up under pressure are the ones that decided in advance what they would refuse.</p>
""",
    },
    {
        "slug": "evaluating-llm-features-without-fooling-yourself",
        "title": "Evaluating LLM features without fooling yourself",
        "author": "lukas@example.com",
        "status": PostStatus.PUBLISHED,
        "featured": True,
        "tags": ["ai-engineering"],
        "days_ago": 1,
        "cover": unsplash("1677442136019-21780ecad995"),
        "excerpt": "A demo that works on five hand-picked prompts tells you almost nothing. Here is a lightweight evaluation loop that catches regressions before your users do.",
        "seo_description": "Build a lightweight LLM evaluation harness: golden sets, graders, regression gates and the traps that make scores lie.",
        "content": """
<p>Almost every LLM feature has the same origin story. Someone tries five prompts, they all look great, and the feature ships. Three weeks later a prompt tweak quietly makes a whole category of answers worse, and nobody notices until a customer does.</p>
<p>The fix is not a better model. It is a small, boring, repeatable <strong>evaluation loop</strong> that you run on every change, the same way you run unit tests.</p>
<h2>Start with a golden set</h2>
<p>A golden set is a collection of real inputs paired with what a good answer must contain. It does not need to be big. Fifty well-chosen cases beat five hundred scraped ones.</p>
<ul>
<li><strong>Pull from production.</strong> Real user phrasing is messier than anything you will invent.</li>
<li><strong>Cover the failure modes.</strong> Include ambiguous questions, adversarial input and cases that should be refused.</li>
<li><strong>Version it.</strong> Treat the file like code; review additions in pull requests.</li>
</ul>
<h2>Pick the cheapest grader that works</h2>
<p>Resist reaching for an LLM judge first. Work down this list and stop at the first one that fits.</p>
<table>
<thead><tr><th>Grader</th><th>Use when</th><th>Cost</th></tr></thead>
<tbody>
<tr><td>Exact or regex match</td><td>Output has a fixed shape (ids, JSON fields)</td><td>Free</td></tr>
<tr><td>Programmatic check</td><td>You can verify against a database or schema</td><td>Free</td></tr>
<tr><td>Embedding similarity</td><td>Paraphrases are acceptable</td><td>Very low</td></tr>
<tr><td>LLM-as-judge with a rubric</td><td>Quality is subjective and multi-part</td><td>Moderate</td></tr>
<tr><td>Human review</td><td>Calibrating the judge, high-stakes cases</td><td>High</td></tr>
</tbody>
</table>
<h2>A minimal harness</h2>
<p>Here is the whole loop in under thirty lines. It runs the cases concurrently, scores them, and fails the build if quality drops below the last accepted baseline.</p>
<pre><code class="language-python">import asyncio, json
from dataclasses import dataclass

@dataclass
class Case:
    id: str
    input: str
    must_include: list[str]
    must_not_include: list[str]

def grade(case: Case, output: str) -&gt; bool:
    text = output.lower()
    return all(s.lower() in text for s in case.must_include) and not any(
        s.lower() in text for s in case.must_not_include
    )

async def run_eval(cases: list[Case], generate) -&gt; float:
    outputs = await asyncio.gather(*(generate(c.input) for c in cases))
    results = [grade(c, o) for c, o in zip(cases, outputs)]
    for c, ok in zip(cases, results):
        if not ok:
            print(f"FAIL {c.id}")
    return sum(results) / len(results)

if __name__ == "__main__":
    cases = [Case(**row) for row in json.load(open("golden.json"))]
    score = asyncio.run(run_eval(cases, generate))
    baseline = json.load(open("baseline.json"))["score"]
    assert score &gt;= baseline - 0.02, f"Regression: {score:.2%} vs baseline {baseline:.2%}"
</code></pre>
<h2>Ways scores lie to you</h2>
<h3>Leakage</h3>
<p>If cases from the golden set end up in your prompt as examples, your score measures memory, not skill. Keep a held-out slice that never appears in prompts.</p>
<h3>Judge bias</h3>
<p>LLM judges prefer longer answers and answers that resemble their own style. Calibrate against a small human-labelled sample and re-check whenever you change the judge model.</p>
<h3>Averages hide cliffs</h3>
<p>An overall score of 92% can conceal a category that dropped from 90% to 40%. Report results by category, not just in aggregate.</p>
<blockquote><p><strong>The habit that matters:</strong> every production failure becomes a new golden case. Over time the set becomes a precise record of what your users actually need.</p></blockquote>
<p>None of this is glamorous. All of it is what separates a feature you can safely improve from one you are afraid to touch.</p>
""",
    },
    {
        "slug": "retrieval-is-a-product-problem",
        "title": "Retrieval is a product problem, not a vector problem",
        "author": "lukas@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["ai-engineering", "product-craft"],
        "days_ago": 19,
        "cover": unsplash("1518770660439-4636190af475"),
        "excerpt": "Teams spend weeks tuning embeddings when the real issue is that nobody decided what a good answer looks like. Start with the user, then pick the index.",
        "seo_description": "Why retrieval-augmented generation succeeds or fails on product decisions: scoping, chunking by meaning and evaluating with real questions.",
        "content": """
<p>When a retrieval-augmented feature disappoints, the instinct is to reach for the vector database settings. Try a different embedding model. Change the chunk size. Add a re-ranker. Sometimes that helps. More often, the real problem is upstream of any index: nobody agreed on what a good answer is.</p>
<h2>Ask the product questions first</h2>
<p>Before touching infrastructure, write down answers to these. They shape every later choice.</p>
<ul>
<li><strong>Who is asking, and what are they trying to finish?</strong> A support agent mid-call needs a snippet. A new hire needs context.</li>
<li><strong>What is the cost of a wrong answer?</strong> A wrong holiday policy is annoying. A wrong dosage is dangerous.</li>
<li><strong>What should happen when nothing relevant exists?</strong> "I do not know" is a feature, and it has to be designed.</li>
</ul>
<h2>Chunk by meaning, not by token count</h2>
<p>Fixed-size chunks split tables from their headers and procedures from their warnings. Chunk along the structure your documents already have: sections, steps, FAQ entries.</p>
<pre><code class="language-typescript">interface Chunk {
  id: string;
  text: string;
  title: string; // the heading path, e.g. "Billing &gt; Refunds &gt; Annual plans"
  source: string;
  updatedAt: string;
}

export function chunkBySection(markdown: string, source: string): Chunk[] {
  const sections = markdown.split(/^(?=## )/m).filter(Boolean);
  return sections.map((text, i) =&gt; {
    const title = text.match(/^## (.+)$/m)?.[1] ?? "Introduction";
    return { id: `${source}#${i}`, text: text.trim(), title, source, updatedAt: new Date().toISOString() };
  });
}
</code></pre>
<p>Prefixing each chunk with its heading path costs a few tokens and often does more for relevance than a bigger model.</p>
<h2>Retrieval quality is measurable</h2>
<p>Take twenty real questions and mark which document should answer each. Then measure whether it appears in the top results before you ever call a language model.</p>
<table>
<thead><tr><th>Metric</th><th>Question it answers</th></tr></thead>
<tbody>
<tr><td>Recall@5</td><td>Is the right passage in the top five at all?</td></tr>
<tr><td>MRR</td><td>How high up is the first correct passage?</td></tr>
<tr><td>Answerable rate</td><td>How often do we correctly decide there is no answer?</td></tr>
</tbody>
</table>
<h2>Design the failure states</h2>
<p>The difference between a trusted assistant and a risky one is what it does when it is unsure. Show sources so users can verify. Prefer a short honest refusal over a confident invention. Offer a human handoff.</p>
<blockquote><p>Good retrieval makes the model's job easy. If you have to be clever in the prompt to compensate, the problem is in the corpus or the question, not the model.</p></blockquote>
<p>Tune the index last. By then you will know exactly what "better" means, and you will be able to prove it.</p>
""",
    },
    {
        "slug": "write-the-press-release-first",
        "title": "Write the press release first: a lighter way to scope product work",
        "author": "author@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["product-craft"],
        "days_ago": 24,
        "cover": unsplash("1522071820081-009f0129c71c"),
        "excerpt": "Specs describe what you will build. A one-page launch note describes why anyone should care. Writing it first exposes weak ideas in an afternoon instead of a quarter.",
        "seo_description": "How writing a one-page launch announcement before building exposes weak product ideas early, with a template and the questions that matter.",
        "content": """
<p>Most product documents are written to be approved, not to be believed. They list requirements, edge cases and milestones, and almost never answer the question a customer will ask in the first five seconds: <em>why should I care?</em></p>
<p>A cheap fix is to write the launch announcement <strong>before</strong> you write the spec. One page, plain language, addressed to a customer. If it is hard to write, the idea is not ready.</p>
<h2>The shape of a good one-pager</h2>
<ol>
<li><strong>A headline a customer would repeat.</strong> No internal code names.</li>
<li><strong>The problem, in their words.</strong> Quote a real person if you can.</li>
<li><strong>The solution, in three sentences.</strong> What changes for them on Monday morning?</li>
<li><strong>How it works, briefly.</strong> One screenshot or sketch beats a page of prose.</li>
<li><strong>The hardest customer question.</strong> Answer it honestly, including the limits.</li>
</ol>
<h2>What it tells you that a spec cannot</h2>
<table>
<thead><tr><th>Signal</th><th>What it usually means</th></tr></thead>
<tbody>
<tr><td>You cannot write the headline</td><td>The benefit is not clear yet</td></tr>
<tr><td>The "problem" sounds like your own roadmap</td><td>You have a solution looking for a customer</td></tr>
<tr><td>Every sentence needs a caveat</td><td>The scope is too broad for a first release</td></tr>
<tr><td>The hardest question has no good answer</td><td>Found a real risk, early and cheaply</td></tr>
</tbody>
</table>
<blockquote><p><strong>A useful test:</strong> read it to someone outside the team. If they ask "so what does it do?", the draft has failed and you have saved yourself a quarter.</p></blockquote>
<h2>Keep it a thinking tool, not a ritual</h2>
<p>The trap is to turn this into a mandatory template that people fill in after the decision has already been made. A few habits keep it honest:</p>
<ul>
<li>Write it before estimating, and revise it as you learn.</li>
<li>Throw away the first draft. It is for thinking, not for sharing.</li>
<li>Reread it at launch. The gaps between the note and the product are your retrospective.</li>
</ul>
<h3>When not to bother</h3>
<p>Small fixes and obvious improvements do not need a page of prose. Reserve this for work that takes more than a couple of weeks or changes how customers behave.</p>
<p>You will not get every launch note right. But a team that keeps asking <em>why would anyone care?</em> will build fewer things nobody wanted.</p>
""",
    },
    {
        "slug": "your-ci-pipeline-is-a-product",
        "title": "Your CI pipeline is a product with users",
        "author": "editor@example.com",
        "status": PostStatus.PUBLISHED,
        "tags": ["developer-workflows"],
        "days_ago": 31,
        "cover": unsplash("1555066931-4365d14bab8c"),
        "excerpt": "A twenty-minute pipeline is a tax on every engineer, every day. Treat it like a product: measure it, set a budget, and fix the slowest step first.",
        "seo_description": "Treat CI as a product: measure pipeline time, cache aggressively, parallelise by test timing and set a latency budget with a GitHub Actions example.",
        "content": """
<p>Nobody plans for a slow pipeline. It happens one reasonable step at a time: another test suite, another linter, another container build. Then one day a one-line fix takes twenty-five minutes to merge, and engineers have learned to batch their changes just to avoid waiting.</p>
<p>That is a product failure. Your CI system has users, hundreds of times a day, and their experience is measured in minutes of lost focus.</p>
<h2>Set a budget and publish it</h2>
<p>Pick a target for the time from push to a green check on a typical pull request. Ten minutes is a good starting point. Put the current number on a dashboard everyone can see, and treat regressions as bugs.</p>
<blockquote><p><strong>Why a number matters:</strong> without a budget, every added step is justified in isolation. With one, each addition has to pay for itself.</p></blockquote>
<h2>Find where the time actually goes</h2>
<p>Resist optimising what you assume is slow. Export step durations and look at the distribution. In most pipelines three things dominate.</p>
<table>
<thead><tr><th>Culprit</th><th>Typical fix</th><th>Typical saving</th></tr></thead>
<tbody>
<tr><td>Dependency installation</td><td>Cache by lockfile hash</td><td>1 to 4 min</td></tr>
<tr><td>One giant test job</td><td>Shard by historical timing</td><td>40 to 70%</td></tr>
<tr><td>Rebuilding unchanged code</td><td>Run only affected packages</td><td>30 to 80%</td></tr>
</tbody>
</table>
<h2>A pipeline that respects your time</h2>
<p>This GitHub Actions workflow caches dependencies, cancels superseded runs, and splits the tests across parallel shards.</p>
<pre><code class="language-yaml">name: CI
on:
  pull_request:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx vitest run --shard=${{ matrix.shard }}/4
</code></pre>
<h3>Cancel what nobody is waiting for</h3>
<p>The <code>concurrency</code> block above stops a stale run the moment a newer commit lands. It is one of the cheapest wins available, and it also frees up your runners.</p>
<h2>Flaky tests are a tax too</h2>
<p>A test that fails one run in twenty teaches people to rerun until green, which hides real failures. Track flakiness explicitly:</p>
<ul>
<li>Quarantine a flaky test the first time it is seen, and open an owner-assigned ticket.</li>
<li>Rerun failures once automatically, and report every test that needed it.</li>
<li>Review the quarantine list weekly so it never becomes a graveyard.</li>
</ul>
<h2>What to do on Monday</h2>
<p>Measure the median and the 90th percentile. Fix the single slowest step. Publish the number. Repeat next sprint. Pipelines get fast the same way they got slow: one small decision at a time.</p>
""",
    },
    # ------------------------------------------------------------------ studio-state stories
    {
        "slug": "design-tokens-that-survive-a-rebrand",
        "title": "Design tokens that survive a rebrand",
        "author": "author@example.com",
        "status": PostStatus.DRAFT,
        "tags": ["frontend-architecture", "product-craft"],
        "days_ago": 0,
        "cover": unsplash("1460925895917-afdab827c52f"),
        "excerpt": "Naming tokens after their purpose, not their color, is the difference between a one-line rebrand and a month of find-and-replace.",
        "content": "<h2>Outline</h2><p>Semantic versus primitive tokens, a worked example, and how we migrated 600 call sites without a freeze.</p><ul><li>Primitive scale</li><li>Semantic aliases</li><li>Theming and dark mode</li></ul>",
    },
    {
        "slug": "why-we-deleted-our-staging-environment",
        "title": "Why we deleted our staging environment",
        "author": "lukas@example.com",
        "status": PostStatus.IN_REVIEW,
        "tags": ["developer-workflows", "system-design"],
        "days_ago": 0,
        "cover": unsplash("1504384308090-c894fdcc538d"),
        "excerpt": "Staging never matched production, so it gave us false confidence. Preview environments and progressive delivery gave us real confidence instead.",
        "content": "<h2>The problem with staging</h2><p>It drifted, it was always broken, and nobody trusted it. Here is what we replaced it with and what we measured afterwards.</p><h2>What we do now</h2><ul><li>Per-pull-request preview environments</li><li>Feature flags with gradual rollout</li><li>Automatic rollback on error budget burn</li></ul>",
    },
    {
        "slug": "observability-on-a-budget",
        "title": "Observability on a budget: what to measure first",
        "author": "editor@example.com",
        "status": PostStatus.SCHEDULED,
        "tags": ["developer-workflows"],
        "days_ahead": 3,
        "cover": unsplash("1531297484001-80022131f5a1"),
        "excerpt": "You do not need a six-figure vendor contract. Four signals and one dashboard answer most production questions.",
        "content": "<h2>Four signals</h2><p>Latency, traffic, errors and saturation. Start there, add structure later, and resist the urge to log everything.</p><h2>One dashboard</h2><p>A single page that answers: is it up, is it fast, and what changed?</p>",
    },
]
