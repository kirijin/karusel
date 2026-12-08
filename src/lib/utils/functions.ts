interface Number {
    round(this: number): number;
    floor(this: number): number;
    ceil(this: number): number;
}

Number.prototype.round = function() {
    return Math.round(this);
};

Number.prototype.floor = function() {
    return Math.floor(this);
};

Number.prototype.ceil = function() {
    return Math.ceil(this);
};

