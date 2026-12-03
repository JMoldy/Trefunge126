0 1 2 3 4 5 6 7 
GOOD: , works
GOOD: : duplicates
GOOD: empty stack pops zero
GOOD: 2-2 = 0
GOOD: | works
GOOD: 0! = 1
GOOD: 7! = 0
GOOD: 8*0 = 0
GOOD: # < jumps into <
GOOD: \ swaps
GOOD: 01` = 0
GOOD: 10` = 1
GOOD: 900pg gets 9
GOOD: p modifies space
Befunge-98 detected.
GOOD: wraparound works
GOOD: a pushes 10
GOOD: b-f push 11-15
GOOD: [ turns left
GOOD: ] turns right
GOOD: instructions between ; are skipped
UNDEF: # across left edge skips easternmost cell in file
UNDEF: # across left edge hits easternmost cell on line
GOOD: 0k^ doesn't execute ^
GOOD: 1k[ turns left from k
GOOD: 4k # jumps 4 times from k
GOOD: 2k ;;;5 executes 5 thrice
GOOD: 2k# jumps twice from k
GOOD: ak47k$ leaves 3 fours on stack
GOOD: 2k6 leaves 3 sixes on stack
GOOD: putting to and getting (-3 -2) worked, assuming working negative Funge-Space
GOOD: 9 / 2 = 4
GOOD: 9 % 2 = 1
About to test division by zero...
GOOD: 1 / 0 = 0
GOOD: 1 % 0 = 0
GOOD: SGML spaces
GOOD: n clears 15-cell stack: assuming it works
GOOD: r reflects
GOOD: 21w turns right
GOOD: ' pushes 20
GOOD: 'vs^ goes through
GOOD: 'vs places v
GOOD: z doesn't reflect
GOOD: 3j jumps over 3 cells
GOOD: 04-j jumps backward the right number of cells
GOOD: 1j ^ jumps into ^
GOOD: 10x goes east
GOOD: 1-1x goes southwest
GOOD: 32x sets delta to (3, 2)
Assuming we can trust x...
GOOD: wraparound with non-cardinal delta appears to work
GOOD: { transfers cells correctly
GOOD: { sets storage offset correctly, and p uses it
GOOD: } resets storage offset
GOOD: } transfers cells correctly
GOOD: { with negative argument works
GOOD: } with negative argument works
GOOD: } reflects when stack stack has only one stack
GOOD: u reflects when stack stack has only one stack
GOOD: u with zero count does nothing
GOOD: u with a positive count transfers cells correctly
GOOD: u with a negative count transfers cells correctly
y claims all of the following:
	That t is implemented
	That buffered I/O is being used
	That the number of bytes per cell is 4 
	That the interpreter's handprint is 1414678070 
	That the interpreter's version is 1 
	That the behaviour of = is unavailable
	That the system's path separator is /
	That this Funge has 2 dimensions
	That the ID of the current IP is 0 
	That the team number of the current IP is 0 
	That the position of the IP was ( 64 89 )
	That the delta of the IP was ( -1 0 )
	That the offset of the IP was ( 0 0 )
	That the least point containing a non-space cell is ( -3 -2 )
	That the greatest point, relative to that point, is ( 183 911 )
	That the day of the month is 3 
	That the month is 12 
	That the year is 2026 
	That the time is 03 : 27 : 08 
	That the size of the stack stack is 1 
	That the stack sizes are [ 0 ] from top to bottom
	That the command-line arguments were: [ null ]
	That the environment variables are:
Best that the above claims are manually verified to be correct.
GOOD: 1y works
GOOD: 5y works
GOOD: dy works
GOOD: 1y and 5y do not disagree about =
No reliable cross-platform method of testing: assume = works
UNDEF: i not implemented according to 1y - cannot test it
UNDEF: can't test o without working i, may overwrite some existing file
1y says this is Concurrent Funge-98

Going to test concurrent execution with 2 IPs.
Assuming that instructions without any particular concurrency-related behaviour, such as ^>v<#, take one tick.
Will continue to produce textual output, so strings must work correctly where concurrency is concerned: "a b" should take 5 ticks, 'a should take 1.

GOOD: basic concurrency seems to work
GOOD: reflected IP copied stack
Parent IP: ID 0 
Child IP: ID 1 
GOOD: child IP executed before parent IP
GOOD: single space takes 0 ticks
GOOD: multiple spaces take 0 ticks
GOOD: z takes 1 tick
GOOD: jumping over code with ; takes 0 ticks
GOOD: 5kz takes 3 ticks
GOOD: "a  b" takes 5 ticks

Done testing concurrent execution.

GOOD: y acts as pick instruction if given large enough argument
GOOD: ] turns flying IP right
GOOD: : on empty stack makes stack size 2 according to y
GOOD: \ on empty stack makes stack size 2 according to y

GOOD: ( pops correctly
GOOD: ) pops correctly

Here's how your interpreter deals with some possibilities unmentioned in the specification...
UNDEF: k with a negative argument reflects
UNDEF: the empty string wrapped around the edge of space contains 1 character(s) (hopefully spaces)
UNDEF: ( with a negative count reflects and pops 0 times or less than the absolute value of the count
UNDEF: ) with a negative count reflects and pops 0 times or less than the absolute value of the count

GOOD: null byte in string and zero compare as equal
GOOD: ' followed by a byte greater than 127 works
GOOD: form feed does not appear to exist in Funge-Space
GOOD: y reports shrunk bounds correctly after spacing top-left corner
GOOD: y reports shrunk bounds correctly after spacing right edge
GOOD: y reports shrunk bounds correctly after spacing bottom edge

The Befunge-98 core has been completely tested.
Moving on to fingerprints.
A line (consider it UNDEF, though not marked as such) will be emitted for each fingerprint tested for, whether or not the interpreter supports it.
If the interpreter loads the fingerprint, subsequent lines will be GOOD or BAD depending on whether the interpreter behaves according to the fingerprint's specification.
Fingerprints will be unloaded after being tested. If ) does not work, it will fail silently.

Testing fingerprint NULL... loaded.
GOOD: all of A-Z reflected

Testing fingerprint HRTI... loaded.
UNDEF: G gives clock granularity as 1 microseconds
GOOD: T reflected when called before M
UNDEF: S pushed 0 
UNDEF: T after M pushed 0 and a second T, after 675 ys, pushed 13000 
GOOD: ET reflected
UNDEF: E without M did not reflect

Testing fingerprint MODE... loaded.
Hovermode:
GOOD: ><^v seem to work in hovermode
BAD: H0| goes straight down
Hopefully turning H off worked...

Testing fingerprint MODU... loaded.
GOOD: a04-M pushes -2
Assuming that "C-language integer remainder" refers to C99 C, it used to be undefined...
GOOD: a04-R pushes 2
GOOD: 0a-04-R pushes -2
GOOD: 0a-04-U pushes 2

Testing fingerprint ORTH... not loaded.
Testing fingerprint PERL... not loaded.
Testing fingerprint REFC... loaded.
UNDEF: 12R34R56R pushed the scalars [ 0 1 2 ]
GOOD: D returned first vector
GOOD: D returned second vector
GOOD: D returned third vector
GOOD: D returned first vector the second time

Testing fingerprint ROMA... loaded.
GOOD: I pushes 1 
GOOD: V pushes 5 
GOOD: X pushes 10 
GOOD: L pushes 50 
GOOD: C pushes 100 
GOOD: D pushes 500 
GOOD: M pushes 1000 

Testing fingerprint TOYS... not loaded.
Testing fingerprint TURT... loaded.
Cannot test TURT's drawing correctness in any way, both due to technical reasons and the fact that the precise results are undefined.
Checked will be only that the instructions don't reflect and pop/push correctly.
The resulting image should contain two dots diagonally adjacent to each other.
GOOD: L pops correctly
GOOD: R pops correctly
GOOD: H pops correctly
GOOD: F pops correctly
GOOD: B pops correctly
GOOD: P pops correctly
GOOD: C pops correctly
GOOD: N pops correctly
GOOD: D pops correctly
GOOD: T pops correctly
GOOD: E pushed 1
GOOD: A pushed 1
GOOD: Q pushed (1, 1)
UNDEF: U pushed, from top to bottom, [ 0 0 0 0 ]
GOOD: I didn't push or pop (or cheated and pushed 1)

Testing fingerprint BASE... loaded.
UNDEF: B outputs 40 as 101000 
UNDEF: H outputs 40 as 28 
UNDEF: O outputs 40 as 50 
UNDEF: N outputs 40 in base 0 as nothing: it reflected
UNDEF: N outputs 40 in base 1 as nothing: it reflected
UNDEF: N outputs 40 in base 2 as 101000 
UNDEF: N outputs 40 in base 3 as 1111 
UNDEF: N outputs 40 in base 4 as 220 
UNDEF: N outputs 40 in base 5 as 130 
UNDEF: N outputs 40 in base 6 as 104 
UNDEF: N outputs 40 in base 7 as 55 
UNDEF: N outputs 40 in base 8 as 50 
UNDEF: N outputs 40 in base 9 as 44 
UNDEF: N outputs 40 in base 10 as 40 
UNDEF: N outputs 40 in base 11 as 37 
UNDEF: N outputs 40 in base 12 as 34 
UNDEF: N outputs 40 in base 13 as 31 
UNDEF: N outputs 40 in base 14 as 2C 
UNDEF: N outputs 40 in base 15 as 2A 
UNDEF: N outputs 40 in base 16 as 28 
UNDEF: N outputs 40 in base 17 as 26 
UNDEF: N outputs 40 in base 18 as 24 
UNDEF: N outputs 40 in base 19 as 22 
UNDEF: N outputs 40 in base 20 as 20 
UNDEF: N outputs 40 in base 21 as 1J 
UNDEF: N outputs 40 in base 22 as 1I 
UNDEF: N outputs 40 in base 23 as 1H 
UNDEF: N outputs 40 in base 24 as 1G 
UNDEF: N outputs 40 in base 25 as 1F 
UNDEF: N outputs 40 in base 26 as 1E 
UNDEF: N outputs 40 in base 27 as 1D 
UNDEF: N outputs 40 in base 28 as 1C 
UNDEF: N outputs 40 in base 29 as 1B 
UNDEF: N outputs 40 in base 30 as 1A 
UNDEF: N outputs 40 in base 31 as 19 
UNDEF: N outputs 40 in base 32 as 18 
UNDEF: N outputs 40 in base 33 as 17 
UNDEF: N outputs 40 in base 34 as 16 
UNDEF: N outputs 40 in base 35 as 15 
UNDEF: N outputs 40 in base 36 as 14 
UNDEF: N outputs 40 in base 37 as nothing: it reflected
UNDEF: N outputs 40 in base 38 as nothing: it reflected
UNDEF: N outputs 40 in base 39 as nothing: it reflected
UNDEF: N outputs 40 in base 40 as nothing: it reflected

Testing fingerprint CPLI... not loaded.
Testing fingerprint DATE... loaded.
GOOD: C pushed [2131,08,31] given 2500000
GOOD: C pushed [-9999,04,01] given -1930544
GOOD: J pushes 98645 given [-4444,12,24]
GOOD: J reflects given [0,0,0]
GOOD: J pushes 990634 given [-2001,2,29]
GOOD: J pushes -1119007 given [-7777,2,29]
GOOD: A claims 2008-04-01 minus 32 days is 2008-02-29
GOOD: D claims the number of days from 2008-04-01 to 2008-02-29 is -32
GOOD: T claims the 366th day of 2008 is 2008-12-31
GOOD: T reflects given day 400 of 2008
GOOD: W claims 2008-08-14 was a Thursday
GOOD: Y claims 2008-08-14 was the 227th day of the year
GOOD: Y reflects given [0,1,1]
GOOD: Y reflects given [1,0,1]
GOOD: Y reflects given [1,1,0]
GOOD: Y reflects given [2008,15,1]
GOOD: Y reflects given [2008,1,32]

Testing fingerprint DIRF... not loaded.
Testing fingerprint EVAR... not loaded.
Testing fingerprint FILE... not loaded.
Testing fingerprint FING... not loaded.
Testing fingerprint FIXP... not loaded.
Testing fingerprint FPSP... loaded.
Because floating point equality is, with epsilons, too tricky, and without them, poorly defined, and because rounding with I is too inaccurate, results of calculations will be UNDEF. The precisely correct answer will follow, to 6 decimal places: the calculated result can be compared to it.

UNDEF: cFP outputs 12 
UNDEF: 0"1234.567890"R results in 1234.56787109375 
GOOD: 8FI is 8
UNDEF: aFeFA results in 24 (24)
UNDEF: cF7FS results in 5 (5)
UNDEF: 6FaFM results in 60 (60)
UNDEF: ASMDF say 355/113 is 3.1415929794311523 (3.141593)
UNDEF: D says 1/0 is 0 (NaN or +infinity)
UNDEF: D says -1/0 is 0 (NaN or -infinity)
UNDEF: B says sin(4.2) is -0.871575653553009 (-0.871576)
UNDEF: C says cos(42) is -0.39998531341552734 (-0.399985)
UNDEF: T says tan(-.42) is -0.44657254219055176 (-0.446573)
UNDEF: E says asin(2) is NaN (actually complex: NaN)
UNDEF: H says acos(0) is 1.5707963705062866 (1.570796)
UNDEF: G says atan(100) is 1.5607966184616089 (1.560797)
UNDEF: K says ln(0) is -Infinity (-infinity)
UNDEF: K says ln(1) is 0 (0)
UNDEF: K says ln(2) is 0.6931471824645996 (0.693147)
UNDEF: L says log10(20) is 1.3010300397872925 (1.301030)
UNDEF: X says exp(3) is 20.08553695678711 (20.085537)
UNDEF: N says -0 is 0 (-0)
UNDEF: V says abs(-15) is 15 (15)
UNDEF: Q says sqrt(8) is 2.8284270763397217 (2.828427)
UNDEF: Y says pow(-8, 9) is -134217728 (-134217728)
UNDEF: Y says pow(2, -7) is 0.0078125 (0.007813)

Testing fingerprint FPDP... loaded.
Because floating point equality is, with epsilons, too tricky, and without them, poorly defined, and because rounding with I is too inaccurate, results of calculations will be UNDEF. The precisely correct answer will follow, to 6 decimal places: the calculated result can be compared to it.

UNDEF: cFP outputs 12 
UNDEF: 0"1234.567890"R results in 1234.56789 
GOOD: 8FI is 8
UNDEF: aFeFA results in 24 (24)
UNDEF: cF7FS results in 5 (5)
UNDEF: 6FaFM results in 60 (60)
UNDEF: ASMDF say 355/113 is 3.1415929203539825 (3.141593)
UNDEF: D says 1/0 is 0 (NaN or +infinity)
UNDEF: D says -1/0 is 0 (NaN or -infinity)
UNDEF: B says sin(4.2) is -0.8715757724135882 (-0.871576)
UNDEF: C says cos(42) is -0.39998531498835127 (-0.399985)
UNDEF: T says tan(-.42) is -0.4465725462845951 (-0.446573)
UNDEF: E says asin(2) is NaN (actually complex: NaN)
UNDEF: H says acos(0) is 1.5707963267948966 (1.570796)
UNDEF: G says atan(100) is 1.5607966601082315 (1.560797)
UNDEF: K says ln(0) is -Infinity (-infinity)
UNDEF: K says ln(1) is 0 (0)
UNDEF: K says ln(2) is 0.6931471805599453 (0.693147)
UNDEF: L says log10(20) is 1.3010299956639813 (1.301030)
UNDEF: X says exp(3) is 20.085536923187668 (20.085537)
UNDEF: N says -0 is 0 (-0)
UNDEF: V says abs(-15) is 15 (15)
UNDEF: Q says sqrt(8) is 2.8284271247461903 (2.828427)
UNDEF: Y says pow(-8, 9) is -134217728 (-134217728)
UNDEF: Y says pow(2, -7) is 0.0078125 (0.007813)

Testing fingerprint 3DSP... not loaded.
Testing fingerprint FRTH... loaded.
GOOD: D after n is 0
GOOD: y and D agree that stack size after y is 26 
GOOD: L rolls value correctly
GOOD: P picks value correctly
GOOD: O overs value correctly
GOOD: R rots value correctly

Testing fingerprint IIPC... loaded.
GOOD: I agrees with 8y
GOOD: A of child agrees with 8y of parent
GOOD: 8yL duplicates
GOOD: L with parent's 8y works
GOOD: G with parent's 8y works
GOOD: another such G works
GOOD: PL with parent's 8y works
Child going dormant...
GOOD: parent IP's stack was changed by P
GOOD: L with child's 8y works
Child should still be dormant.
UNDEF: woke up from dormancy
GOOD: G with child's 8y works
Child should have woken up.

Testing fingerprint IMAP... loaded.
GOOD: C without remaps doesn't reflect
GOOD: '4'5M5 pushes 4
UNDEF: remap chains don't work, '4'5M'5'7M7 pushes 5
UNDEF: no remap chains, '4'5M'5'7M'5O7 pushed 5
GOOD: '5O unmapped 5 to push 5
GOOD: mapping non-ASCII octet works
UNDEF: mapping -1 reflects
UNDEF: mapping 256 reflects
GOOD: C works, '6'7MC7 pushes 7

Testing fingerprint INDV... not loaded.
Testing fingerprint REXP... not loaded.
Testing fingerprint SOCK... not loaded.
Testing fingerprint STRN... loaded.
GOOD: A works
GOOD: C claims "foo" is greater than "Foo"
GOOD: C claims "Bar" is less than "bar"
GOOD: C claims "qUx" is equal to itself
GOOD: F finds 'oba' in 'Foobar'
GOOD: F pushes 0 on 'foo' in 'bar'
GOOD: Cannot test D reliably. If this line begins with "GOOD: ", it worked.
GOOD: G works
GOOD: P works
GOOD: "zaB"2L is "Ba"
UNDEF: 00L leaves 0 on stack
UNDEF: "ooF"01-L reflects
GOOD: "zaB"2R is "az"
UNDEF: 00R leaves 0 on stack
UNDEF: "ooF"01-R reflects
GOOD: "zaBraBooF"34M is "BarB"
UNDEF: 000M leaves 0 on stack
UNDEF: "ooF"101-M eats the string
UNDEF: "ooF"01-1M reflects
UNDEF: "ooF"42M reflects
UNDEF: "ooF"24M leaves "o" on stack
GOOD: 0N is 0
GOOD: "foo"N is 3
GOOD: "0987654321"VS is 1234567890

Testing fingerprint SUBR... not loaded.
Testing fingerprint TIME... loaded.
UNDEF: YODHMS claim that the local time is (or was a few moments ago) 2026 - 12 - 3   03 : 27 : 08 
UNDEF: YODHMS claim that the GMT   time is (or was a few moments ago) 2026 - 12 - 3   09 : 27 : 08 
GOOD: L seems to work
UNDEF: F claims that it is the 336 day of the year
UNDEF: W claims that it is the 4 day of the week, starting from sunday

Testing fingerprint JSTR... not loaded.

About to test detailed () behaviour with two fingerprints.
MODU and ROMA were chosen for their simplicity (for implementers) and partially overlapping instruction set.
Loaded ROMA, then MODU.
GOOD: M has MODU semantics
GOOD: CDILRUVX doesn't reflect
Unloaded ROMA.
GOOD: M has ROMA semantics
GOOD: RU doesn't reflect
GOOD: all of CDILVX reflected
Unloaded MODU.
GOOD: R and U reflected

About to test, using ROMA, whether t copies the parent IP's loaded fingerprint semantics to the child IP.
This is unmentioned in the specification, and thus is UNDEF.
Loaded ROMA.
Forked into child IP.
UNDEF: IVXLCDM didn't reflect: child IP has ROMA loaded

The Mycology Befunge-98 test suite is practically done.
Trying to quit with q. If the return status is 15, consider it GOOD...
