#include <charconv>
#include <cstdint>
#include <iostream>
#include <string_view>
bool parse(std::string_view s, std::uint64_t& value) {
    auto r = std::from_chars(s.data(), s.data()+s.size(), value);
    return r.ec == std::errc{} && r.ptr == s.data()+s.size();
}
int main(int argc, char** argv) {
    std::uint64_t stock=0, requested=0;
    if (argc != 3 || !parse(argv[1], stock) || !parse(argv[2], requested) || requested == 0) {
        std::cerr << "invalid input\n"; return 2;
    }
    if (requested > stock) { std::cerr << "insufficient stock\n"; return 1; }
    std::cout << stock-requested << '\n';
    return 0;
}
