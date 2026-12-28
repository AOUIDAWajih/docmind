import { test } from "node:test";
import assert from "node:assert/strict";
import { claimFor, highlight, keywords, sentences } from "./highlight.ts";

const PASSAGE =
  "Zorbex conçoit des capteurs industriels. La société a été fondée en 2019 à Lyon par Marie Dupont. " +
  "Son produit phare, le Kappa-7, pèse 42 grammes.";

test("sentences keeps the text intact", () => {
  assert.equal(sentences(PASSAGE).join(""), PASSAGE);
  assert.equal(sentences(PASSAGE).length, 3);
});

test("keywords ignore accents, short words and stopwords but keep numbers", () => {
  const k = keywords("La société a été fondée en 2019");
  assert.ok(k.has("societe") && k.has("fondee") && k.has("2019"));
  assert.ok(!k.has("la") && !k.has("en") && !k.has("ete"));
});

test("claimFor returns the sentence carrying the marker", () => {
  const answer = "Zorbex a été fondée en 2019 [1]. Le Kappa-7 pèse 42 grammes [2].";
  assert.match(claimFor(answer, 2), /42 grammes/);
  assert.doesNotMatch(claimFor(answer, 2), /2019|\[/);
});

test("highlight marks the supporting sentence", () => {
  const seg = highlight(PASSAGE, "Zorbex a été fondée en 2019 à Lyon");
  const hits = seg.filter((s) => s.hit);
  assert.equal(hits.length, 1);
  assert.match(hits[0].text, /fondée en 2019/);
  assert.equal(seg.map((s) => s.text).join(""), PASSAGE);
});

test("highlight marks nothing when nothing matches", () => {
  assert.equal(highlight(PASSAGE, "photosynthèse chlorophylle").filter((s) => s.hit).length, 0);
});
