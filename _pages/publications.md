---
layout: page
permalink: /publications/
title: publications
description:
nav: true
nav_order: 2
---

<!-- _pages/publications.md -->

<!-- Bibsearch Feature -->

{% include bib_search.liquid %}

<h2 class="publications-section-heading">Publications</h2>

<div class="publications">

{% bibliography --query @inproceedings,@article[abbr!=Preprint] %}

</div>

<h2 class="publications-section-heading">Preprints</h2>

<div class="publications">

{% bibliography --query @article[abbr=Preprint] %}

</div>
